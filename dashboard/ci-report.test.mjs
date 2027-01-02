import assert from "node:assert/strict";
import test from "node:test";
import { zipSync } from "fflate";
import { parseReport, compareRows, verdict } from "./app/ci-report.mjs";
import { summary } from "./app/automation.mjs";
import { outcome } from "./app/suite-metrics.mjs";

const ok = {
  uri: "/orders",
  id: 1,
  path: "",
  limit: 100,
  strict: true,
  excluded: 0,
  maxChanges: 0,
  changed: 0,
  ms: 25,
  state: "Passed",
  expected: 200,
  status: 200,
};
const allowed = {
  ...ok,
  uri: "/items",
  id: 2,
  path: "items.json",
  maxChanges: 1,
  changed: 1,
};
const error = {
  ...ok,
  id: 3,
  uri: "/error",
  state: "Error",
  status: undefined,
  ms: undefined,
  changed: undefined,
};
const slow = { ...ok, id: 4, uri: "/slow", ms: 101 };
function fixture(rows = [ok, allowed, error, slow]) {
  return {
    ...summary("portable", null, rows, "ci"),
    version: 2,
    policy: { name: "API", revision: 2 },
    requests: rows.map((r) => ({ ...r, outcome: outcome(r) })),
  };
}
const encode = (d) => Buffer.from(JSON.stringify(d));
test("imports a ZIP or JSON and retains only the metrics and endpoint fields", () => {
  const data = {
    ...fixture(),
    githubRunId: "12345",
    attempt: "2",
    completedAt: "2027-01-01T10:00:00Z",
    suiteName: "Store",
  };
  data.requests[0].body = "not retained";
  const bytes = encode(data);
  const report = parseReport(
    zipSync({
      "results/summary.json": bytes,
      "junit.xml": Buffer.from("ignored"),
    }),
  );
  assert.deepEqual(report, parseReport(bytes));
  assert.equal(report.github, "12345.2");
  assert.equal(report.time, Date.parse(data.completedAt));
  assert.deepEqual(report.results.map(verdict), [
    "Passed",
    "Allowed",
    "Error",
    "Slow",
  ]);
  assert.ok(!JSON.stringify(report).includes("not retained"));
  const legacy = parseReport(
    encode({ ...fixture([ok]), version: 1, policy: undefined }),
  );
  assert.equal(legacy.time, null);
  assert.equal(legacy.suite, "");
});
test("rejects ambiguous archives, excessive sizes and conflicting fields", () => {
  const data = fixture(),
    bytes = encode(data);
  for (const file of [
    zipSync({ "summary.json": bytes, "dir/summary.json": bytes }),
    zipSync({ "summary.json": new Uint8Array(1048577) }),
    zipSync({ "other.json": bytes }),
    Buffer.alloc(4194305),
    Buffer.from('{"x":1,"x":2}'),
  ])
    assert.throws(() => parseReport(file));
  for (const patch of [
    { passed: 9 },
    { p95: 500 },
    { status: "passed" },
    { completedAt: "bad" },
    { version: 99 },
    { requests: [] },
  ])
    assert.throws(() => parseReport(encode({ ...data, ...patch })));
  for (const patch of [
    { outcome: "Error" },
    { uri: "/api?token=hidden" },
    { ms: -1 },
    { id: 4 },
    { changed: 2 },
    { strict: 1 },
  ])
    assert.throws(() =>
      parseReport(
        encode({
          ...data,
          requests: [{ ...ok, ...patch }, ...data.requests.slice(1)],
        }),
      ),
    );
});
test("compares by URI and occurrence across reordered and missing requests", () => {
  const now = [allowed, { ...ok, ms: 120 }, ok, error];
  const before = [ok, { ...ok, state: "Error" }, allowed, slow];
  assert.deepEqual(
    compareRows(now, before).map((r) => r.trend),
    ["Same outcome", "Regression", "Recovered", "Added", "Removed"],
  );
  assert.equal(compareRows([ok], null)[0].trend, "—");
});
