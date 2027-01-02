import { test } from "node:test";
import assert from "node:assert/strict";
import { childEnv } from "./app/child-env.mjs";
test("CLI and PDF children omit dashboard credentials and CI tokens regardless of case", () => {
  const env = {
    Path: "bin",
    TEMP: "tmp",
    diffquay_github_token: "private",
    DIFFQUAY_WEBHOOK_URL: "private",
    DIFFQUAY_DB: "private",
    GH_TOKEN: "private",
    GITHUB_TOKEN: "private",
    ACTIONS_RUNTIME_TOKEN: "private",
    ACTIONS_ID_TOKEN_REQUEST_TOKEN: "private",
    NPM_TOKEN: "private",
    NODE_AUTH_TOKEN: "private",
  };
  assert.deepEqual(childEnv(env), { Path: "bin", TEMP: "tmp" });
  assert.equal(env.GH_TOKEN, "private");
});
