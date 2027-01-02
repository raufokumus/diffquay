import { test } from "node:test";
import assert from "node:assert/strict";
import { zipSync } from "fflate";
import { syncArtifacts } from "./app/github-sync.mjs";
import { pullRequests, recommendedBase } from "./app/ci-git.mjs";
import { summary } from "./app/automation.mjs";

const repo = "test/store",
  head = "b".repeat(40),
  base = "a".repeat(40);
const artifact = {
  id: 12,
  name: "diffquay-suite",
  created_at: "2027-01-02T09:00:00Z",
  workflow_run: { id: 42, head_sha: head },
};
const request = {
  uri: "/orders",
  id: 1,
  path: "",
  limit: null,
  strict: true,
  excluded: 0,
  maxChanges: 0,
  changed: 1,
  ms: 25,
  state: "Changed",
  outcome: "Changed",
  expected: 200,
  status: 200,
};
const data = {
  ...summary("portable", null, [request], "ci"),
  version: 1,
  requests: [request],
  suiteName: "Orders",
  githubRunId: "42",
  attempt: "1",
};
const zip = zipSync({ "summary.json": Buffer.from(JSON.stringify(data)) });
test("sync authenticates only to GitHub and verifies artifact identity and PR", async () => {
  const calls = [];
  const send = async (url, opts) => {
    calls.push([url, opts]);
    if (url.includes("?per_page"))
      return Response.json({
        artifacts: [
          artifact,
          { ...artifact, id: 13, expired: true },
          { ...artifact, id: 14 },
        ],
      });
    if (url.endsWith("/zip"))
      return Response.redirect(
        "https://sample.blob.core.windows.net/file?sig=private",
      );
    if (url.includes("windows.net")) return new Response(zip);
    return Response.json({
      id: 42,
      head_sha: head,
      head_branch: "feat",
      event: "pull_request",
      pull_requests: [{ number: 3, base: { ref: "main", sha: base } }],
    });
  };
  const result = await syncArtifacts({ repo, known: [14] }, "private", send);
  assert.equal(calls.length, 4);
  assert.equal(calls[0][1].headers.Authorization, "Bearer private");
  assert.equal(calls[2][1].headers, undefined);
  assert.equal(calls[2][1].redirect, "error");
  assert.ok(calls[3][0].endsWith("/runs/42/attempts/1"));
  assert.ok(!JSON.stringify(result).includes("private"));
  assert.equal(result.rows[0].git.pr, 3);
  assert.equal(result.rows[0].git.baseSha, base);
});
test("invalid input, missing access, untrusted redirects and corrupt archives", async () => {
  for (const value of [
    "../repo",
    "x/y?z",
    "a/b/c",
    "x/..",
    "https://github.com/test/repo",
  ])
    await assert.rejects(
      syncArtifacts({ repo: value }, "test", () => assert.fail()),
      /owner/,
    );
  const list = () => Response.json({ artifacts: [artifact] });
  assert.equal((await syncArtifacts({ repo }, "", list)).needsToken, true);
  await assert.rejects(
    syncArtifacts({ repo }, "test", () => new Response("", { status: 403 })),
    /Actions read/,
  );
  for (const url of [
    "https://example.org/x",
    "http://test.blob.core.windows.net",
    "https://test.blob.core.windows.net/x",
  ]) {
    const calls = [];
    const result = await syncArtifacts({ repo }, "test", (u) => {
      calls.push(u);
      return u.includes("?per_page")
        ? list()
        : u.endsWith("/zip")
          ? Response.redirect(url)
          : new Response("bad");
    });
    assert.deepEqual(result.skipped, [12]);
    assert.equal(calls.length, url.endsWith("windows.net/x") ? 3 : 2);
  }
});
test("PR regressions prefer the exact target commit and isolate repositories", () => {
  const main = {
    suite: "Orders",
    git: { repo, event: "push", branch: "main", sha: base },
    results: [{ ...request, state: "Passed", changed: 0 }],
  };
  const pr = {
    ...main,
    git: {
      repo,
      event: "pull_request",
      pr: 7,
      base: "main",
      baseSha: base,
      branch: "orders",
      sha: head,
    },
    results: [request],
  };
  const other = { ...main, git: { ...main.git, repo: "different/store" } };
  const fallback = { ...main, git: { ...main.git, sha: "c".repeat(40) } };
  const list = pullRequests([pr, pr, other, fallback, main]);
  assert.equal(list.length, 1);
  assert.equal(list[0].regressions, 1);
  assert.equal(list[0].prior, main);
  assert.equal(recommendedBase(pr, [other]), undefined);
  assert.equal(recommendedBase(pr, [fallback]), fallback);
  assert.equal(recommendedBase(main, [pr, fallback]), fallback);
});
