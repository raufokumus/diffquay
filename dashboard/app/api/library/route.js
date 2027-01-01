import { DatabaseSync } from "node:sqlite";
import { resolve } from "node:path";
import { guard } from "../../guard.mjs";
import { library } from "../../library.mjs";
import { explore } from "../../engine.mjs";
const send = (data, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
export async function POST(req) {
  const blocked = guard(req, 8 * 1024 * 1024);
  if (blocked) return blocked;
  const data = await req.json().catch(() => null);
  if (!["save", "list", "open", "remove"].includes(data?.action))
    return send({ error: "Invalid library request." }, 400);
  let metadata, db;
  if (data.action === "save") {
    if (
      data.confirm !== true ||
      typeof data.spec !== "string" ||
      Buffer.byteLength(data.spec) > 2097152
    )
      return send({ error: "Confirm a file up to 2 MiB." }, 400);
    const result = await explore({ spec: data.spec });
    if (!result.ok) return result;
    metadata = await result.json();
  }
  try {
    db = new DatabaseSync(resolve(process.env.DIFFQUAY_DB || "../diffquay.db"));
    const result = library(db, data.action, data, metadata);
    return result
      ? send(result)
      : send({ error: "Revision unavailable." }, 404);
  } catch {
    return send(
      { error: "Library unavailable. Check SQLite access and retry." },
      503,
    );
  } finally {
    db?.close();
  }
}
