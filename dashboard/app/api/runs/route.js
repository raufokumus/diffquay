import { guard } from "../../guard.mjs";
import { DatabaseSync } from "node:sqlite";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { save, history } from "../../store.mjs";
const send = (data, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
async function handle(req) {
  const blocked = guard(req, 12 * 1024 * 1024);
  if (blocked) return blocked;
  const write = req.method === "POST";
  const path = resolve(process.env.DIFFQUAY_DB || "../diffquay.db");
  if (!write && !existsSync(path)) return send({ groups: [] });
  let db;
  try {
    const data = write ? await req.json() : null;
    db = new DatabaseSync(path, { readOnly: !write });
    db.exec("PRAGMA busy_timeout=2500");
    if (write) return send(save(db, data));
    db.exec("BEGIN");
    const p = new URL(req.url).searchParams;
    return send(
      history(
        db,
        p.get("series"),
        Number(p.get("id")),
        Math.max(0, parseInt(p.get("offset")) || 0),
      ),
    );
  } catch (e) {
    return send({}, e instanceof TypeError ? 400 : 503);
  } finally {
    db?.close();
  }
}
export const GET = handle;
export const POST = handle;
