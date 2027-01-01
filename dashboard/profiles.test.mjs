import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { profiles } from "./app/profiles.mjs";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const data = {
  action: "create",
  target: "http://localhost:4000",
  name: "Billing",
  rules: { strict: true, ignore: ["/trace", "/trace"] },
};
test("profiles survive reopening and cannot be changed by stale editors or other targets", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "dq-profile-"));
  const path = join(dir, "test.db");
  let db = new DatabaseSync(path);
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const { profile } = profiles(db, data);
  assert.deepEqual(profile.rules.ignore, ["/trace"]);
  db.close();
  db = new DatabaseSync(path);
  assert.deepEqual(profiles(db, { action: "list" }).list, [profile]);
  assert.equal(profiles(db, { ...data, name: " billing " }).status, 409);
  const target = "http://localhost:5000";
  assert.ok(profiles(db, { ...data, target }).profile);
  assert.equal(
    profiles(db, { ...profile, target, action: "remove" }).status,
    409,
  );
  const update = {
    ...profile,
    action: "update",
    name: "Invoices",
    rules: { strict: false, ignore: [] },
  };
  const next = profiles(db, update).profile;
  assert.equal(next.revision, 2);
  assert.equal(next.name, "Invoices");
  assert.equal(profiles(db, update).status, 409);
  assert.equal(profiles(db, { ...profile, action: "remove" }).status, 409);
  assert.equal(profiles(db, { ...next, action: "remove" }).removed, profile.id);
  assert.equal(profiles(db, { action: "list" }).list.length, 1);
});
test("profile validation rejects invalid names, targets and rules", (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  for (const bad of [
    { name: "  " },
    { name: "a".repeat(65) },
    { target: "https://example.com" },
    { rules: { strict: true, ignore: ["bad"] } },
    { action: "remove" },
    { action: "unknown" },
  ])
    assert.equal(profiles(db, { ...data, ...bad }).status, 400);
  assert.deepEqual(profiles(db, { action: "list" }).list, []);
});
