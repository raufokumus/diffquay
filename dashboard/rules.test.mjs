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
