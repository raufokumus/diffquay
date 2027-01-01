import { resolve } from "node:path";
import { guard, localOrigin } from "../../guard.mjs";
import { explore } from "../../engine.mjs";
import { readFile } from "node:fs/promises";
const send = (d, status = 200) =>
  Response.json(d, { status, headers: { "Cache-Control": "no-store" } });
export async function POST(req) {
  const blocked = guard(req, 8 * 1024 * 1024);
  if (blocked) return blocked;
  const q = await req.json().catch(() => null);
  if (!q || typeof q !== "object" || Array.isArray(q)) return send({}, 400);
  if (
    q.method &&
    q.method !== "GET" &&
    (!["POST", "PUT", "PATCH"].includes(q.method) ||
      q.confirm !== true ||
      typeof q.body !== "string" ||
      typeof q.path !== "string" ||
      !q.path ||
      Buffer.byteLength(q.body) > 2097152)
  )
    return send({ error: "Confirm a JSON write up to 2 MiB." }, 400);
  if (q.path !== undefined && typeof q.path !== "string") return send({}, 400);
  if (q.demo)
    q.spec = await readFile(resolve("../contracts/openapi.yaml"), "utf8");
  if (typeof q.spec !== "string" || Buffer.byteLength(q.spec) > 2097152)
    return send({ error: "Invalid file size." }, 400);
  if (q.path && !localOrigin(q.target))
    return send({ error: "Enter a local HTTP origin with a port." }, 400);
  return explore(q);
}
