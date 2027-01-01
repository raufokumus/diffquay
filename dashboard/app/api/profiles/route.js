import { DatabaseSync } from "node:sqlite";
import { resolve } from "node:path";
import { guard } from "../../guard.mjs";
import { profiles } from "../../profiles.mjs";

export async function POST(req) {
  const blocked = guard(req, 64 * 1024);
  if (blocked) return blocked;
  const input = await req.json().catch(() => null);
  let db;
  try {
    db = new DatabaseSync(resolve(process.env.DIFFQUAY_DB || "../diffquay.db"));
    const { status = 200, ...data } = profiles(db, input);
    return Response.json(data, {
      status,
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return Response.json(
      { error: "Profile storage unavailable." },
      { status: 503 },
    );
  } finally {
    db?.close();
  }
}
