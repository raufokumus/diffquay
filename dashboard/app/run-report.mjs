import { ruleArgs } from "./rules.mjs";
import { resolve } from "node:path";
import { execFile } from "node:child_process";
export async function runReport(
  file,
  id,
  target,
  rules,
  method = "GET",
  body = "",
) {
  const write = method !== "GET";
  const bin = resolve(
    process.env.DIFFQUAY_BIN ||
      (process.platform === "win32" ? "../diffquay.exe" : "../diffquay"),
  );
  const stdout = await new Promise((resolve, reject) => {
    const env = { ...process.env };
    delete env.DIFFQUAY_WEBHOOK_URL;
    delete env.DIFFQUAY_GITHUB_TOKEN;
    const child = execFile(
      bin,
      [
        "report",
        file,
        String(id),
        target,
        ...ruleArgs(rules),
        ...(write ? ["--write", method] : []),
      ],
      { timeout: 16000, windowsHide: true, env },
      (err, out) => (err ? reject(err) : resolve(out)),
    );
    child.stdin.on("error", () => {});
    child.stdin.end(write ? body : "");
  });
  return Number(stdout.trim());
}
