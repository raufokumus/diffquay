import test from "node:test";
import assert from "node:assert/strict";
import { defaults, ruleArgs, ruleError } from "./app/rules.mjs";

test("default reports need no flags and strict exclusions stay literal", () => {
  assert.deepEqual(ruleArgs(defaults), []);
  const rules = {
    strict: true,
    ignore: ["/items/0", "/a~1b/~0id", "/items/0", "/a --write PATCH"],
  };
  assert.equal(ruleError(rules), "");
  assert.deepEqual(ruleArgs(rules), [
    "--strict",
    "--ignore=/items/0",
    "--ignore=/a~1b/~0id",
    "--ignore=/a --write PATCH",
  ]);
});
test("reject malformed and oversized rules before replay", () => {
  for (const r of [
    null,
    {},
    false,
    { ...defaults, strict: 1 },
    { ...defaults, write: true },
    { ...defaults, ignore: "/id" },
    ...[
      ["id"],
      ["/a~"],
      ["/a~3"],
      ["/a\0"],
      [null],
      ["/".repeat(257)],
      Array(33).fill("/id"),
    ].map((ignore) => ({ ...defaults, ignore })),
  ]) {
    assert.ok(ruleError(r));
  }
});

import { importProfile, portableProfile, nextPaths } from "./app/rules.mjs";
test("portable profile round trip excludes target and storage metadata", () => {
  const doc = portableProfile(" Orders ", {
    strict: true,
    ignore: ["/items/*/id", "/items/*/id"],
  });
  assert.deepEqual(importProfile(JSON.stringify(doc)), {
    version: 1,
    name: "Orders",
    rules: { strict: true, ignore: ["/items/*/id"] },
  });
  for (const bad of [
    { ...doc, version: 2 },
    { ...doc, target: "http://localhost:4000" },
    { ...doc, name: " " },
    { ...doc, rules: { strict: true, ignore: ["bad"] } },
  ])
    assert.throws(() => importProfile(JSON.stringify(bad)));
  assert.throws(() => importProfile(" ".repeat(65537)));
});
test("wildcards advance only through arrays and support escaped segments", () => {
  const paths = nextPaths(["/items/*/a~1b", "/items/0/qty"], "items", false);
  assert.deepEqual(nextPaths(paths, "1", false), []);
  assert.deepEqual(nextPaths(paths, "0", true), ["/a~1b", "/qty"]);
  assert.equal(nextPaths(nextPaths(paths, "1", true), "a/b", false), null);
  assert.equal(nextPaths(["/*"], "0", true), null);
});
