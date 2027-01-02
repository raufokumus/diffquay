import { parseReport } from "./ci-report.mjs";

export class SyncError extends Error {}
const validId = (n) => Number.isSafeInteger(n) && n > 0;
const sha = (s) => typeof s === "string" && /^[0-9a-f]{40}$/.test(s);
const branch = (s) => typeof s === "string" && s.length > 0 && s.length <= 512;
const max = 4 * 1024 * 1024;
async function bytes(response) {
  if (!response.ok || Number(response.headers.get("content-length")) > max)
    throw Error();
  const parts = [];
  let length = 0;
  for await (const chunk of response.body) {
    length += chunk.length;
    if (length > max) throw Error();
    parts.push(chunk);
  }
  return Buffer.concat(parts);
}
export async function syncArtifacts(
  input,
  token,
  send = fetch,
  onlyArtifact = null,
) {
  const { repo, known = [], name = "diffquay-suite" } = input ?? {};
  if (
    typeof repo !== "string" ||
    !/^[a-z\d][a-z\d-]{0,38}\/[a-z\d_.-]{1,100}$/i.test(repo) ||
    /\/\.{1,2}$/.test(repo) ||
    typeof name !== "string" ||
    !/^[\w.-]{1,100}$/.test(name) ||
    !Array.isArray(known) ||
    known.length > 200 ||
    !known.every(validId)
  )
    throw new SyncError("Enter owner/repository and an artifact name.");
  const root = "https://api.github.com/repos/" + repo + "/actions/";
  const signal = AbortSignal.timeout(30000);
  async function api(path, archive = false) {
    const headers = {
      Accept: "application/vnd.github+json",
      "User-Agent": "DiffQuay-Dashboard",
    };
    if (token) headers.Authorization = "Bearer " + token;
    const res = await send(root + path, {
      headers,
      redirect: "manual",
      cache: "no-store",
      signal,
    });
    if (
      res.status === 401 ||
      res.status === 403 ||
      (res.status === 404 && !archive)
    )
      throw new SyncError(
        "Check repository access, Actions read permission and GitHub rate limits.",
      );
    if (archive) {
      if (res.status !== 302) throw Error();
      const url = new URL(res.headers.get("location"));
      if (
        url.protocol !== "https:" ||
        url.username ||
        url.password ||
        url.port ||
        !/\.(blob\.core\.windows\.net|actions\.githubusercontent\.com|githubusercontent\.com)$/.test(
          url.hostname,
        )
      )
        throw Error();
      // Never forward GitHub credentials to signed artifact URLs.
      return bytes(
        await send(url.href, { redirect: "error", cache: "no-store", signal }),
      );
    }
    return JSON.parse((await bytes(res)).toString("utf8"));
  }
  const { artifacts } = await api(
    "artifacts?per_page=50&name=" + encodeURIComponent(name),
  );
  const pending = artifacts.filter(
    (a) =>
      (!onlyArtifact || a.id === onlyArtifact) &&
      a.name === name &&
      !a.expired &&
      validId(a.id) &&
      !known.includes(a.id),
  );
  const rows = [],
    skipped = [],
    invalid = [];
  if (!token)
    return { rows, skipped, available: pending.length, needsToken: true };
  for (const a of pending) {
    if (rows.length >= 5 || rows.length + skipped.length >= 10) break;
    try {
      if (a.size_in_bytes > max || !validId(a.workflow_run?.id)) throw Error();
      const archive = await api("artifacts/" + a.id + "/zip", true);
      let report;
      try {
        report = parseReport(archive);
      } catch {
        invalid.push(a.id);
        throw Error();
      }
      const id = a.workflow_run.id;
      if (report.github && report.github.split(".")[0] !== String(id))
        throw Error();
      const attempt = report.github.split(".")[1];
      const run = await api(
        "runs/" + id + (attempt ? "/attempts/" + attempt : ""),
      );
      if (
        run.id !== id ||
        !sha(run.head_sha) ||
        !branch(run.head_branch) ||
        run.head_sha !== a.workflow_run.head_sha
      )
        throw Error();
      const pr =
        run.event === "pull_request" && run.pull_requests?.length === 1
          ? run.pull_requests[0]
          : null;
      const time = Date.parse(a.created_at);
      if (!Number.isFinite(time)) throw Error();
      rows.push({
        ...report,
        suite: report.suite || name,
        time,
        github: report.github || String(id),
        git: {
          repo: repo.toLowerCase(),
          artifact: a.id,
          name,
          run: id,
          branch: run.head_branch,
          sha: run.head_sha,
          event: run.event,
          ...(validId(pr?.number) && branch(pr.base?.ref) && sha(pr.base?.sha)
            ? { pr: pr.number, base: pr.base.ref, baseSha: pr.base.sha }
            : {}),
        },
      });
    } catch (e) {
      if (e instanceof SyncError || signal.aborted) throw e;
      skipped.push(a.id);
    }
  }
  return { rows, skipped, invalid, available: pending.length };
}
