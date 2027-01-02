import { childEnv } from "../../child-env.mjs";
import { suiteReport } from "../../suite-report.mjs";
import { guard } from "../../guard.mjs";
import { DatabaseSync } from "node:sqlite";
import { resolve } from "node:path";
import { existsSync } from "node:fs";
import { chromium } from "playwright-core";
import { render } from "../../export.mjs";
async function pdf(html) {
  const executablePath = process.env.DIFFQUAY_BROWSER;
  const env = childEnv();
  const browser = await chromium.launch(
    executablePath
      ? { executablePath, env }
      : { env, channel: process.platform === "win32" ? "msedge" : "chrome" },
  );
  try {
    const page = await browser.newPage({
      javaScriptEnabled: false,
      offline: true,
    });
    await page.setContent(html);
    return await page.pdf({
      format: "A4",
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: "<span></span>",
      footerTemplate:
        '<div style="font:10px Arial;color:#63738a;width:100%;text-align:center">DiffQuay &nbsp; · &nbsp; <span class="pageNumber"></span> / <span class="totalPages"></span></div>',
      margin: { top: "17mm", bottom: "20mm", left: "16mm", right: "16mm" },
    });
  } finally {
    await browser.close();
  }
}
export async function POST(req) {
  const blocked = guard(req, 4096);
  if (blocked) return blocked;
  const {
    id,
    format,
    suite = false,
    baseline,
  } = (await req.json().catch(() => null)) || {};
  if (
    typeof suite !== "boolean" ||
    (baseline !== undefined &&
      (!Number.isSafeInteger(baseline) || baseline < 1 || baseline >= id)) ||
    !Number.isSafeInteger(id) ||
    id < 1 ||
    !["pdf", "html"].includes(format)
  )
    return new Response(null, { status: 400 });
  const path = resolve(process.env.DIFFQUAY_DB || "../diffquay.db");
  if (!existsSync(path)) return new Response(null, { status: 404 });
  let db, html;
  try {
    db = new DatabaseSync(path, { readOnly: true });
    db.exec("PRAGMA busy_timeout=2000; BEGIN");
    if (suite) {
      html = suiteReport(db, id, baseline);
      if (!html) return new Response(null, { status: 404 });
    } else {
      const run = db
        .prepare("SELECT * FROM validation_runs WHERE id=?")
        .get(id);
      if (!run) return new Response(null, { status: 404 });
      const points = db
        .prepare(
          "SELECT id,score,coverage,stopped FROM validation_runs WHERE series=? AND id<=? ORDER BY id DESC LIMIT 30",
        )
        .all(run.series, id)
        .reverse();
      html = render(run, points);
    }
  } catch {
    return new Response(null, { status: 503 });
  } finally {
    db?.close();
  }
  try {
    const body = format === "pdf" ? await pdf(html) : html;
    return new Response(body, {
      headers: {
        "Content-Type":
          format === "pdf" ? "application/pdf" : "text/html; charset=utf-8",
        "Content-Disposition":
          'attachment; filename="diffquay-' +
          (suite ? "suite" : "run") +
          "-" +
          id +
          "." +
          format +
          '"',
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response(null, { status: 502 });
  }
}
