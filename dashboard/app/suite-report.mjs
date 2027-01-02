import { esc, reportStyle } from "./export.mjs";
import {
  metrics,
  outcome,
  slow,
  plot,
  series,
  value,
  difference,
} from "./suite-metrics.mjs";

function graph(points, key) {
  const dots = plot(points, key);
  return `<svg viewBox="0 0 280 72" aria-label="Run trend">
 <path d="M0 7H280 M0 36H280 M0 65H280" stroke="#d5dee7" fill="none"/>
 ${dots
   .map(({ x, y }, i) => {
     if (y == null) return "";
     const prev = dots[i - 1];
     return (
       (prev?.y == null
         ? ""
         : `<line x1="${prev.x}" y1="${prev.y}" x2="${x}" y2="${y}" stroke="#007964" stroke-width="2"/>`) +
       `<circle cx="${x}" cy="${y}" r="3" fill="#007964"/>`
     );
   })
   .join("")}</svg>`;
}
function result(r) {
  return [
    outcome(r),
    r.policy &&
      r.policy.name +
        " v" +
        r.policy.revision +
        " / " +
        (r.policy.path || "defaults") +
        " / max " +
        r.policy.maxChanges,
    r.status && "HTTP " + r.status,
    value(r.ms, " ms"),
    r.changed > 0 && r.changed + " findings",
    slow(r) && "over limit",
  ]
    .filter(Boolean)
    .map(esc)
    .join(" · ");
}
const limit = (m) => (m.limit == null ? "off" : esc(m.limit) + " ms");

export function suiteReport(db, id, baseline) {
  const suite = db
    .prepare(
      "SELECT s.* FROM regression_suites s JOIN regression_runs r ON r.suite=s.id WHERE r.id=?",
    )
    .get(id);
  if (!suite) return null;
  const runs = db
    .prepare(
      "SELECT * FROM (SELECT id,created,results FROM regression_runs WHERE suite=? ORDER BY id DESC LIMIT 30) WHERE id<=? ORDER BY id DESC",
    )
    .all(suite.id, id)
    .reverse()
    .map((r) => ({ ...r, results: JSON.parse(r.results) }));
  if (!runs.length) return null;
  const run = runs.at(-1),
    prior = runs.find((r) => r.id === baseline && r.id < id);
  if (baseline !== undefined && !prior) return null;
  const points = runs.map(metrics),
    current = points.at(-1),
    base = prior && metrics(prior);
  const members = JSON.parse(suite.members);
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>DiffQuay · Suite run #${id}</title>
 ${reportStyle}<style>.pair section{min-width:0;padding:11px}strong{font-size:23px}article p{margin-left:0}article div{display:block}section p{margin:4px 0;font-size:12px}</style><body>
 <header><b>DiffQuay</b><small>Regression suite / Run #${id}</small></header>
 <h1>${esc(suite.name)}</h1><p>${esc(run.created)} UTC · ${esc(suite.target)} · Limit ${limit(current)}</p>
 <div class="pair">${series
   .map(
     ([
       key,
       title,
       unit,
     ]) => `<section><small>${title}</small><strong>${value(current[key], unit)}</strong>
 ${graph(points, key)}<p>#${points[0].id} → #${id}</p>${base ? `<p>${difference(current, base, key)} vs #${base.id} (${value(base[key], unit)})</p>` : ""}</section>`,
   )
   .join("")}</div>
 <div class="status"><span>${current.passed} of ${current.total} passed</span><span>${current.slow} over limit</span><span>${run.results.filter((r) => r.state === "Error").length} errors</span></div>
 ${base ? `<p>Baseline #${base.id} · ${esc(prior.created)} UTC · Limit ${limit(base)}</p>` : ""}
 ${base && base.limit !== current.limit ? "<p>Limits differ. A faster response can still fail a stricter limit.</p>" : ""}
 <h2>Request outcomes</h2>
 ${run.results
   .map((r) => {
     const old = prior?.results.find((x) => x.id === r.id);
     return `<article><code>GET ${esc(members.find((m) => m.id === r.id)?.uri)} · #${esc(r.id)}</code>
 <p class="${outcome(r) === "Passed" ? "Match" : "Mismatch"}">Run #${id} · ${result(r)}</p>
 ${old ? `<p>Baseline #${base.id} · ${result(old)}</p>` : ""}</article>`;
   })
   .join("")}
 <footer>Passing requests match the recording and stay within the run limit. Errors count as failures. Mean and nearest-rank P95 include only timed responses. Changes in pass rate are in percentage points. Charts end at the selected run.</footer></body></html>`;
}
