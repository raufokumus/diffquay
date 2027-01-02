import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

// Keep bundle-controlled text out of Markdown links, mentions and table markup.
function cell(value) {
  const text = String(value);
  return (
    Array.from(text.slice(0, 150))
      .map((c) =>
        /[a-zA-Z0-9 ./_-]/.test(c) ? c : "&#" + c.codePointAt(0) + ";",
      )
      .join("") + (text.length > 150 ? "…" : "")
  );
}
export function renderSummary(data) {
  const rows = data.requests;
  if (!rows?.length)
    return "### DiffQuay · Error\n\nNo results. Check the bundle, target and runner configuration.";
  const allowed = rows.filter(
    (r) => r.changed > 0 && r.changed <= r.maxChanges,
  );
  const failed = rows.filter((r) => r.outcome !== "Passed");
  const lines = [
    "### DiffQuay · " + data.status,
    "",
    "**" +
      data.passed +
      "/" +
      data.total +
      " passed** · " +
      failed.length +
      " failed · " +
      data.slow +
      " slow · " +
      data.errors +
      " errors · P95 " +
      (data.p95 == null ? "—" : data.p95 + " ms"),
    "",
    "Bundle v" +
      data.version +
      " · " +
      (data.policy
        ? "Policy **" + cell(data.policy.name) + "** v" + data.policy.revision
        : "Suite rules") +
      " · " +
      (data.limit == null ? "No latency limit" : "Limit " + data.limit + " ms"),
    "",
    "Failed requests: " +
      (failed.map((r) => "#" + r.id).join(", ") || "none") +
      " · Allowed changes: " +
      allowed.reduce((sum, r) => sum + r.changed, 0),
    "",
    "| # | GET | Result | Expected → actual | Time | Changes / max | Rule | Strict | Ignored |",
    "|---|---|---|---|---|---|---|---|---|",
  ];
  for (const r of rows) {
    const verdict = r.outcome === "Passed" && r.changed ? "Allowed" : r.outcome;
    lines.push(
      "| " +
        [
          r.id,
          cell(r.uri),
          verdict,
          r.expected + " → " + (r.status ?? "—"),
          r.ms == null ? "—" : r.ms + " ms",
          (r.changed ?? "—") + " / " + r.maxChanges,
          cell(r.path || "Defaults"),
          r.strict ? "Yes" : "No",
          r.excluded,
        ].join(" | ") +
        " |",
    );
  }
  return lines.join("\n");
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const data = JSON.parse(readFileSync(process.argv[2], "utf8"));
  console.log(renderSummary(data));
  if (process.env.GITHUB_ACTIONS === "true") {
    for (const r of data.requests ?? []) {
      if (r.outcome === "Passed") continue;
      const reason =
        r.outcome === "Error"
          ? "Replay unavailable"
          : r.outcome === "Slow"
            ? r.ms + " ms exceeded " + r.limit + " ms"
            : r.changed + " findings exceeded " + r.maxChanges;
      console.error(
        "::error title=DiffQuay GET #" +
          r.id +
          "::" +
          reason +
          ". See the job summary for the endpoint and policy.",
      );
    }
  }
}
