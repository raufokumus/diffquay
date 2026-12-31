import { DatabaseSync } from "node:sqlite";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { resolve } from "node:path";
import { existsSync } from "node:fs";
const file = () => resolve(process.env.DIFFQUAY_DB || "../diffquay.db");
const send = (data, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
function allowed(req) {
  const host = req.headers.get("host");
  return (
    /^(localhost|127\.0\.0\.1):\d+$/.test(host) &&
    req.headers.get("sec-fetch-site") !== "cross-site" &&
    (req.method === "GET" ||
      (req.headers.get("origin") === "http://" + host &&
        req.headers.get("content-type") === "application/json"))
  );
}
export async function POST(req) {
  if (!allowed(req)) return send({}, 403);
  const { id, target } = (await req.json().catch(() => null)) || {};
  if (
    !Number.isSafeInteger(id) ||
    id < 1 ||
    typeof target !== "string" ||
    !/^http:\/\/(localhost|127\.0\.0\.1):[1-9]\d{0,4}$/.test(target) ||
    Number(target.split(":").at(-1)) > 65535
  )
    return send(
      { error: "Use http://localhost:PORT or http://127.0.0.1:PORT." },
      400,
    );
  if (!existsSync(file()))
    return send({ error: "Recording database missing." }, 404);
  try {
    const bin = resolve(
      process.env.DIFFQUAY_BIN ||
        (process.platform === "win32" ? "../diffquay.exe" : "../diffquay"),
    );
    const { stdout } = await promisify(execFile)(
      bin,
      ["report", file(), String(id), target],
      { timeout: 16000, windowsHide: true },
    );
    return send({ id: Number(stdout.trim()) });
  } catch (e) {
    return send(
      {
        error:
          e.code === "ENOENT"
            ? "Set DIFFQUAY_BIN to the v0.3 executable."
            : "Replay failed. Check the local target, JSON response and database.",
      },
      502,
    );
  }
}
export function GET(req) {
  if (!allowed(req)) return send({}, 403);
  if (!existsSync(file())) return send({ list: [] });
  let db;
  try {
    db = new DatabaseSync(file(), { readOnly: true });
    db.exec("PRAGMA busy_timeout=1500");
    if (
      !db.prepare("SELECT name FROM sqlite_master WHERE name='reports'").get()
    )
      return send({ list: [] });
    const id = Number(new URL(req.url).searchParams.get("id"));
    const list = db
      .prepare(
        "SELECT id,created,request_id,target,changed FROM reports ORDER BY id DESC LIMIT 200",
      )
      .all();
    const row = db
      .prepare("SELECT * FROM reports WHERE id=?")
      .get(id || list[0]?.id || 0);
    return send({
      list,
      report: row && { ...row, payload: undefined, ...JSON.parse(row.payload) },
    });
  } catch {
    return send({ error: "Reports unavailable." }, 503);
  } finally {
    db?.close();
  }
}

