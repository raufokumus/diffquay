import { execFile } from "node:child_process";
import { resolve } from "node:path";
const send = (d, status = 200) =>
  Response.json(d, { status, headers: { "Cache-Control": "no-store" } });
export function explore(q) {
  const bin = resolve(
    process.env.DIFFQUAY_BIN ||
      (process.platform === "win32" ? "../diffquay.exe" : "../diffquay"),
  );
  return new Promise((done) => {
    const env = { ...process.env };
    delete env.DIFFQUAY_GITHUB_TOKEN;
    const child = execFile(
      bin,
      ["explore"],
      { env, timeout: 16000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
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
