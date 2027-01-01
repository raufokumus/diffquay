import { DatabaseSync } from "node:sqlite";
import { resolve } from "node:path";
import { guard } from "../../guard.mjs";
import { runReport } from "../../run-report.mjs";
import { suites } from "../../suite-store.mjs";

export async function POST(req) {
  const blocked = guard(req, 1024 * 1024 + 4096);
  if (blocked) return blocked;
  const input = await req.json().catch(() => null);
  const file = resolve(process.env.DIFFQUAY_DB || "../diffquay.db");
  let db;
  try {
    db = new DatabaseSync(file);
    const { status = 200, ...data } = await suites(db, input, (...args) =>
      runReport(file, ...args),
    );
    return Response.json(data, {
      status,
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return Response.json(
      { error: "Suite storage unavailable. Check the database and refresh." },
      { status: 503 },
    );
  } finally {
    db?.close();
  }
}
