import { unzipSync } from "fflate";
import { parseUnique, validPath } from "./policy.mjs";
import { normalizeRecording, maxBytes } from "./suite-format.mjs";
import { profileNameOK } from "./rules.mjs";
import { metrics, outcome, validLimit } from "./suite-metrics.mjs";

function check(ok) {
  if (!ok)
    throw Error(
      "Expected a complete DiffQuay portable suite summary with consistent request results.",
    );
}
const number = (v, max = 2147483647) =>
  Number.isInteger(v) && v >= 0 && v <= max;
export function parseReport(bytes) {
  if (bytes.length > 4 * maxBytes)
    throw Error("Choose a report ZIP up to 4 MiB.");
  if (bytes[0] === 80 && bytes[1] === 75) {
    let found = false;
    const files = unzipSync(bytes, {
      filter: (f) => {
        if (!/(^|\/)summary\.json$/.test(f.name)) return false;
        if (found || f.originalSize > maxBytes)
          throw Error("Expected a single summary.json up to 1 MiB.");
        found = true;
        return true;
      },
    });
    bytes = Object.values(files)[0];
    if (!bytes) throw Error("No summary.json in this ZIP.");
  }
  if (bytes.length > maxBytes) throw Error("Summary exceeds 1 MiB.");
  const d = parseUnique(
    new TextDecoder("utf-8", { fatal: true }).decode(bytes),
  );
  check(
    d?.event === "suite.completed" &&
      d.source === "ci" &&
      d.suite === "portable" &&
      [1, 2].includes(d.version) &&
      validLimit(d.limit) &&
      Array.isArray(d.requests) &&
      d.requests.length >= 1 &&
      d.requests.length <= 20,
  );
  const p = d.policy;
  if (d.version === 2)
    check(
      profileNameOK(p?.name) &&
        Number.isSafeInteger(p.revision) &&
        p.revision > 0,
    );
  else check(!p);
  const results = d.requests.map((r, i) => {
    check(
      r?.id === i + 1 &&
        r.limit === d.limit &&
        typeof r.strict === "boolean" &&
        number(r.excluded, 32) &&
        number(r.maxChanges) &&
        typeof r.path === "string" &&
        (!r.path || validPath(r.path)) &&
        (p || (!r.path && !r.maxChanges)),
    );
    normalizeRecording({ method: "GET", uri: r.uri, status: r.expected });
    const {
      id,
      uri,
      path,
      limit,
      expected,
      strict,
      excluded,
      maxChanges,
      state,
    } = r;
    const row = {
      id,
      uri,
      path,
      limit,
      expected,
      strict,
      excluded,
      maxChanges,
      state,
    };
    if (state === "Error")
      check(
        r.ms === undefined && r.status === undefined && r.changed === undefined,
      );
    else {
      check(
        number(r.ms) &&
          number(r.status, 599) &&
          r.status >= 100 &&
          number(r.changed) &&
          state === (r.changed > maxChanges ? "Changed" : "Passed"),
      );
      Object.assign(row, { ms: r.ms, status: r.status, changed: r.changed });
    }
    check(r.outcome === outcome(row));
    return row;
  });
  const stats = metrics({ results });
  for (const k of ["passed", "total", "mean", "p95", "slow", "rate"])
    check(stats[k] === d[k]);
  const errors = results.filter((r) => r.state === "Error").length;
  check(
    d.errors === errors &&
      d.status ===
        (errors ? "error" : stats.passed === stats.total ? "passed" : "failed"),
  );
  check(d.suiteName === undefined || profileNameOK(d.suiteName));
  check(
    d.completedAt === undefined ||
      (typeof d.completedAt === "string" &&
        Number.isFinite(Date.parse(d.completedAt))),
  );
  const github =
    typeof d.githubRunId === "string" &&
    /^\d{1,20}$/.test(d.githubRunId) &&
    typeof d.attempt === "string" &&
    /^\d{1,10}$/.test(d.attempt)
      ? d.githubRunId + "." + d.attempt
      : "";
  return {
    suite: d.suiteName ?? "",
    time: d.completedAt ? Date.parse(d.completedAt) : null,
    github,
    policy: p ? p.name + " v" + p.revision : "Suite rules",
    limit: d.limit,
    results,
  };
}
export function verdict(row) {
  return outcome(row) === "Passed" && row.changed > 0
    ? "Allowed"
    : outcome(row);
}
export function compareRows(current, prior) {
  function index(rows) {
    const counts = new Map();
    return new Map(
      rows.map((r) => {
        const n = (counts.get(r.uri) ?? 0) + 1;
        counts.set(r.uri, n);
        return [r.uri + "\0" + n, r];
      }),
    );
  }
  const a = index(current),
    b = index(prior ?? []);
  return [...new Set([...a.keys(), ...b.keys()])].map((key) => {
    const now = a.get(key),
      before = b.get(key);
    const trend = !prior
      ? "—"
      : !now
        ? "Removed"
        : !before
          ? "Added"
          : outcome(now) === "Passed" && outcome(before) !== "Passed"
            ? "Recovered"
            : outcome(now) !== "Passed" && outcome(before) === "Passed"
              ? "Regression"
              : verdict(now) !== verdict(before)
                ? "Outcome changed"
                : "Same outcome";
    return { key, now, before, trend };
  });
}
