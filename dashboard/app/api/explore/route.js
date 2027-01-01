import { execFile } from "node:child_process";
import { resolve } from "node:path";
import { readFile } from "node:fs/promises";
const send = (d, status = 200) =>
  Response.json(d, { status, headers: { "Cache-Control": "no-store" } });
export async function POST(req) {
  const host = req.headers.get("host");
  if (
    !/^(localhost|127\.0\.0\.1):\d+$/.test(host) ||
    req.headers.get("origin") !== "http://" + host ||
    req.headers.get("content-type") !== "application/json"
  )
    return send({}, 403);
  if (Number(req.headers.get("content-length") || Infinity) > 8 * 1024 * 1024)
    return send({ error: "Upload a file under 2 MiB." }, 413);
  const q = await req.json().catch(() => null);
  if (!q) return send({}, 400);
  if (
    q.method &&
    q.method !== "GET" &&
    (!["POST", "PUT", "PATCH"].includes(q.method) ||
      q.confirm !== true ||
      typeof q.body !== "string" ||
      Buffer.byteLength(q.body) > 2097152)
  )
    return send({ error: "Confirm a JSON write up to 2 MiB." }, 400);
  if (q.demo)
    q.spec = await readFile(resolve("../contracts/openapi.yaml"), "utf8");
  if (typeof q.spec !== "string" || Buffer.byteLength(q.spec) > 2097152)
    return send({ error: "Invalid file size." }, 400);
  if (
    q.path &&
    (!/^http:\/\/(localhost|127\.0\.0\.1):[1-9]\d{0,4}$/.test(q.target) ||
      Number(q.target.split(":").pop()) > 65535)
  )
    return send({ error: "Enter a local HTTP origin with a port." }, 400);
  const bin = resolve(
    process.env.DIFFQUAY_BIN ||
      (process.platform === "win32" ? "../diffquay.exe" : "../diffquay"),
  );
  return new Promise((done) => {
    const child = execFile(
      bin,
      ["explore"],
      { timeout: 16000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
      (err, stdout) => {
        if (err)
          return done(
            send(
              {
                error:
                  err.code === "ENOENT"
                    ? "Build the DiffQuay executable first."
                    : q.path
                      ? "Check the local API, path values, JSON schema and 2 MiB limit. A write may have reached the target."
                      : "Expected self-contained OpenAPI 3.0.x or Swagger 2.0 JSON or YAML.",
              },
              422,
            ),
          );
        try {
          done(
            send({
              ...JSON.parse(stdout),
              ...(q.demo ? { spec: q.spec } : {}),
            }),
          );
        } catch {
          done(send({ error: "Update the DiffQuay executable." }, 500));
        }
      },
    );
    child.stdin.on("error", () => {});
    child.stdin.end(
      JSON.stringify({
        spec: q.spec,
        method: q.method || "GET",
        body: q.body || "",
        confirm: q.confirm === true,
        path: q.path || "",
        target: q.target || "",
        params: q.params || {},
      }),
    );
  });
}
