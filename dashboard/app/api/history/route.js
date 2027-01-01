import { DatabaseSync } from "node:sqlite";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

export const dynamic = "force-dynamic";
export function GET(request) {
  if (
    !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(
      request.headers.get("host") || "",
    ) ||
    request.headers.get("sec-fetch-site") === "cross-site"
  )
    return new Response(null, { status: 403 });
  const path = resolve(process.env.DIFFQUAY_DB || "../diffquay.db");
  if (!existsSync(path)) return Response.json({ sessions: [], rows: [] });
  let db;
  try {
    db = new DatabaseSync(path, { readOnly: true });
    db.exec("PRAGMA busy_timeout=1000; BEGIN");
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE name='sessions'").get())
      return Response.json({ sessions: [], rows: [] });
    const sessions = db
      .prepare(
        "SELECT id,target,started FROM sessions ORDER BY id DESC LIMIT 100",
      )
      .all();
    const id =
      Number(new URL(request.url).searchParams.get("id")) || sessions[0]?.id;
    const rows = id
      ? db
          .prepare(
            "SELECT id,recorded,coalesce(json_extract(payload,'$.method'),'GET') method,json_extract(payload,'$.redacted') redacted,json_extract(payload,'$.uri') uri,json_extract(payload,'$.status') status,json_extract(payload,'$.ms') ms FROM requests WHERE session_id=? ORDER BY id DESC LIMIT 200",
          )
          .all(id)
      : [];
    const selected = Number(new URL(request.url).searchParams.get("request"));
    const item = rows.find((r) => r.id === selected) || rows[0];
    if (item) {
      const record = JSON.parse(
        db.prepare("SELECT payload FROM requests WHERE id=?").get(item.id)
          .payload,
      );
      item.shape = record.shape;
      item.request = record.request;
    }
    return Response.json(
      { sessions, rows },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      {
        error:
          "Cannot read DiffQuay history. Check the database path and retry.",
      },
      { status: 503 },
    );
  } finally {
    db?.close();
  }
}
