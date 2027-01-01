import { summarize } from "./batch.mjs";
export const esc = (x) =>
  String(x ?? "").replace(
    /[&<>"']/g,
    (k) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        k
      ],
  );
const pct = (n) => (n == null ? "—" : n + "%");
function trend(points, key, color) {
  const x = (i) =>
    points.length === 1 ? 140 : 6 + (i * 268) / (points.length - 1);
  const y = (r) => 65 - r[key] * 0.58;
  const ok = (r) => r && !r.stopped && r[key] != null;
  return `<svg viewBox="0 0 280 72" aria-hidden="true">
 <path d="M0 7H280 M0 36H280 M0 65H280" stroke="#e0e7ed" fill="none"/>
 ${points.map((r, i) => (!ok(r) ? "" : (ok(points[i - 1]) ? `<line x1="${x(i - 1)}" x2="${x(i)}" y1="${y(points[i - 1])}" y2="${y(r)}" stroke="${color}" stroke-width="2"/>` : "") + `<circle cx="${x(i)}" cy="${y(r)}" r="3" fill="${color}"/>`)).join("")}</svg>`;
}
export const reportStyle = ` <style>
 *{box-sizing:border-box}body{font:14px/1.5 Arial,sans-serif;color:#18253a;max-width:930px;margin:auto;padding:36px;overflow-wrap:anywhere}header,.pair,.status{display:flex;align-items:center;gap:14px;justify-content:space-between}header{border-bottom:2px solid #162a3f;padding-bottom:14px}header b{font-size:20px;letter-spacing:-.8px}header b:before{content:'◈';color:#007964;margin-right:8px}small,h2{font-size:11px;font-weight:bold;text-transform:uppercase;letter-spacing:1px;color:#516279}h1{font-size:29px;line-height:1.2;letter-spacing:-1px;margin:24px 0 6px}p{color:#53657b;margin:6px 0 16px}section{border:1px solid #d5dee7;border-radius:10px;flex:1;padding:16px}strong{display:block;font-size:32px;line-height:1.3}svg{width:100%;display:block;margin-top:8px}.status{justify-content:start;flex-wrap:wrap;margin:16px 0}.status span{border-radius:4px;background:#eef2f7;padding:5px 9px}.Match{color:#007964}.Mismatch,.Error{color:#ac391b}h2{margin-top:24px;break-after:avoid}article{break-inside:avoid;border-top:1px solid #d5dee7;padding:12px 0}article>div{display:grid;grid-template-columns:100px 1fr auto;gap:10px}code{font-size:12px}article p{margin:5px 0 0 110px;font-size:13px}footer{border-top:2px solid #d5dee7;padding-top:14px;color:#52637a;font-size:12px;margin-top:22px;break-inside:avoid}
 @media screen and (max-width:620px){body{padding:16px}.pair{display:block}section{margin-bottom:10px}article>div{display:block}article p{margin-left:0}article code{display:block}}
 @media print{body{padding:0;font-size:13px}*{print-color-adjust:exact}.pair{break-inside:avoid}}
 </style>`;
export function render(run, points) {
  const rows = JSON.parse(run.payload),
    { counts, checked, score, coverage } = summarize(rows);
  const metrics = [
    [
      "Compatibility",
      score,
      counts.Match + " of " + checked + " checks matched",
      "score",
      "#007964",
    ],
    [
      "Coverage",
      coverage,
      checked + " of " + rows.length + " operations checked",
      "coverage",
      "#6149bc",
    ],
  ];
  const text = esc;
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>DiffQuay · Run #${run.id}</title>
 ${reportStyle}<body>
 <header><b>DiffQuay</b><small>Validation report &nbsp; / &nbsp; #${run.id}</small></header>
 <h1>${text(run.title)} · v${text(run.version)}</h1>
 <p>${text(run.kind)}${run.stopped ? " (stopped)" : ""} &nbsp; / &nbsp; ${text(run.created)} UTC &nbsp; / &nbsp; ${text(run.target)}</p>
 <div class="pair">${metrics.map(([label, n, caption, key, color]) => `<section><small>${label}</small><strong style="color:${color}">${pct(n)}</strong>${caption}${points.length > 1 ? trend(points, key, color) : ""}</section>`).join("")}</div>
 ${points.length > 1 ? `<p>0–100% · ${points.length} runs in this series through #${run.id}. Gaps indicate stopped or unavailable results.</p>` : ""}
 <div class="status">${Object.entries(counts)
   .filter(([, n]) => n)
   .map(([k, n]) => `<span class="${k}">${n} ${k}</span>`)
   .join("")}</div>
 <h2>Endpoint results</h2>
 ${rows
   .map(
     ({ op, state, response, reason }) =>
       `<article><div><b class="${esc(state)}">${esc(state)}</b><code>${esc(op.Method)} ${esc(op.Path)}</code><span>${response ? "HTTP " + esc(response.Status) + " · " + esc(response.Millis) + " ms" : ""}</span></div>${[
         reason,
         ...(response?.Issues || []),
       ]
         .filter(Boolean)
         .map((msg) => "<p>" + esc(msg) + "</p>")
         .join("")}</article>`,
   )
   .join("")}
 <footer>Compatibility counts matches among conclusive checks. Coverage counts conclusive checks across all operations in scope. Response bodies and supplied path values are excluded.</footer></body></html>`;
}
