import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parsePolicy, serialize, maxBytes } from "./app/policy.mjs";

test("CI example survives editing with explicit resets and inheritance", () => {
  const doc = parsePolicy(
    readFileSync(
      new URL("../testdata/ci/batch-policy.json", import.meta.url),
      "utf8",
    ),
  );
  doc.endpoints["orders.json"].ignore = [];
  doc.endpoints["orders.json"].maxChanges = 0;
  const exported = parsePolicy(serialize(doc));
  assert.deepEqual(exported.endpoints["orders.json"], {
    ignore: [],
    maxChanges: 0,
  });
  assert.deepEqual(exported.endpoints["users.json"], { strict: false });
  assert.deepEqual(exported.defaults.ignore, ["/items/*/id"]);
});
test("reject ambiguous JSON before import", () => {
  for (const raw of [
    "{}",
    "{",
    '{"version":1.0,"endpoints":{}}',
    '{"version":1,"endpoints":{"x.json":{"strict":true,"str\\u0069ct":false}}}',
    '{"version":1,"endpoints":{"x.json":{},"x.json":{}}}',
    '{"version":1,"defaults":{"maxChanges":1e2},"endpoints":{}}',
    " ".repeat(maxBytes) + "{}",
  ])
    assert.throws(() => parsePolicy(raw));
});
test("validate endpoint paths and rules on export", () => {
  for (const name of [
    "../a.json",
    "/a.json",
    "*.json",
    "a//b.json",
    "users",
    "a\\b.json",
  ])
    assert.throws(() => serialize({ version: 1, endpoints: { [name]: {} } }));
  for (const defaults of [
    null,
    { strict: 1 },
    { ignore: ["/bad~"] },
    { ignore: Array(33).fill("/id") },
    { maxChanges: 2147483648 },
    { maxChanges: -1 },
    { maxChange: 1 },
  ])
    assert.throws(() => serialize({ version: 1, defaults, endpoints: {} }));
  assert.doesNotThrow(() =>
    serialize({
      version: 1,
      endpoints: { "items/list.json": { maxChanges: 2147483647 } },
    }),
  );
});
