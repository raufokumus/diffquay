import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { suites } from "./app/suite-store.mjs";
import { suiteReport } from "./app/suite-report.mjs";

const name = "Store <checks>",
  doc = {
    version: 1,
    defaults: { strict: true, ignore: ["/id"] },
    endpoints: { "users.json": { strict: false, ignore: [], maxChanges: 1 } },
  };
const save = { action: "policySave", name, doc, head: null };
test("SQLite policy revisions survive reopening and detect stale writes", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "dq-policy-"));
  const file = join(dir, "policy.db");
  let db = new DatabaseSync(file);
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  for (const args of [
    { name: " " },
    { name: "a".repeat(65) },
    { doc: { version: 2 } },
  ])
    assert.equal((await suites(db, { ...save, ...args })).status, 400);
  const first = await suites(db, save);
  db.close();
  db = new DatabaseSync(file);
  assert.equal(
    (await suites(db, { ...save, name: name.toLowerCase() })).status,
    409,
  );
  const update = {
    ...save,
    head: first.id,
    doc: { version: 1, endpoints: {} },
  };
  const second = await suites(db, update);
  assert.equal(second.revision, 2);
  assert.equal((await suites(db, update)).status, 409);
  const old = await suites(db, { action: "policyRead", version: first.id });
  assert.deepEqual(old.doc, doc);
  assert.equal(
    (await suites(db, { ...save, doc: old.doc, head: second.id })).revision,
    3,
  );
  assert.deepEqual(
    (await suites(db, { action: "policyList" })).versions.map(
      (v) => v.revision,
    ),
    [3, 2, 1],
  );
  assert.equal((await suites(db, { ...save, name: "Copy" })).revision, 1);
});
test("pinned rules, thresholds and immutable history across manual, CI and scheduled runs", async (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const target = "http://localhost:4030";
  const bundle = {
    kind: "diffquay.suite",
    version: 1,
    name: "test",
    rules: { strict: false, ignore: [] },
    requests: ["/users", "/orders"].map((uri) => ({
      method: "GET",
      uri,
      status: 200,
    })),
  };
  const { id } = await suites(db, { action: "import", target, bundle });
  const { id: version } = await suites(db, save);
  const pin = {
    action: "bind",
    id,
    target,
    version,
    mapping: ["users.json", ""],
  };
  for (const patch of [
    { mapping: [] },
    { mapping: ["", "missing.json"] },
    { version: 999 },
    { target: "bad" },
  ])
    assert.equal((await suites(db, { ...pin, ...patch })).status, 400);
  assert.deepEqual(await suites(db, pin), {});
  assert.equal((await suites(db, { id, action: "export" })).bundle.version, 2);
  await suites(db, {
    ...save,
    head: version,
    doc: { version: 1, endpoints: {} },
  });
  db.exec(
    "CREATE TABLE reports(id INTEGER PRIMARY KEY,request_id,changed,payload)",
  );
  const seen = [];
  async function replay(i, origin, rules) {
    seen.push(rules);
    const busy = await suites(db, { ...pin, version: null });
    assert.equal(busy.status, 409);
    return db
      .prepare("INSERT INTO reports(request_id,changed,payload) VALUES(?,1,?)")
      .run(i, JSON.stringify({ after: { status: 200, ms: 5 } }))
      .lastInsertRowid;
  }
  await suites(db, {
    action: "configure",
    target,
    id,
    minutes: 5,
    budget: 4,
    notify: "off",
  });
  db.exec("UPDATE suite_jobs SET due=1");
  for (const source of ["manual", "ci", "scheduled"]) {
    const result = await suites(
      db,
      { action: "run", id, target },
      replay,
      source,
    );
    assert.deepEqual(seen.splice(0), [
      { strict: false, ignore: [] },
      { strict: true, ignore: ["/id"] },
    ]);
    assert.equal(result.summary.passed, source === "scheduled" ? 0 : 1);
    assert.equal(result.results[0].policy.revision, 1);
    assert.equal(result.results[1].state, "Changed");
  }
  assert.deepEqual(await suites(db, { ...pin, version: null }), {});
  const restored = await suites(db, { action: "run", id, target }, replay);
  assert.equal(restored.summary.passed, 0);
  assert.deepEqual(seen, [bundle.rules, bundle.rules]);
  const { runs } = await suites(db, { id, action: "history" });
  assert.equal(runs[1].results[0].policy.path, "users.json");
  assert.match(suiteReport(db, runs[1].id), /Store &lt;checks&gt; v1/);
  await suites(db, pin);
  await suites(db, { action: "delete", id });
  assert.equal(db.prepare("SELECT count(*) n FROM suite_policies").get().n, 0);
  assert.equal((await suites(db, { action: "policyList" })).versions.length, 2);
});
