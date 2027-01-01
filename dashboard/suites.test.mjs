import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { suites } from "./app/suite-store.mjs";

test("Immutable GET suites isolate errors and preserve prior runs", async (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const call = (action, args = {}, replay) =>
    suites(db, { action, ...args }, replay);
  assert.deepEqual(await call("list"), { records: [], list: [] });
  db.exec(
    "CREATE TABLE requests(id INTEGER PRIMARY KEY,session_id,recorded,payload); CREATE TABLE reports(id INTEGER PRIMARY KEY,request_id,changed,payload)",
  );
  for (const patch of [
    {},
    { method: "GET" },
    { method: "POST" },
    { redacted: true },
    { uri: "/users/[redacted]" },
  ])
    db.prepare(
      "INSERT INTO requests(session_id,recorded,payload) VALUES(1,'now',?)",
    ).run(JSON.stringify({ uri: "/orders", status: 200, ...patch }));
  assert.deepEqual(
    (await call("list")).records.map((r) => r.id),
    [2, 1],
  );
  const target = "http://localhost:4000",
    rules = { strict: true, ignore: ["/items/*/id"] },
    draft = { name: "Orders", target, ids: [2, 1], rules };
  for (const ids of [[], [1, 1], [1, 3], [4], [5], [6]])
    assert.equal((await call("create", { ...draft, ids })).status, 400);
  assert.equal(
    (await call("create", { ...draft, target: "https://example.org" })).status,
    400,
  );
  const { id } = await call("create", draft);
  assert.equal((await call("create", draft)).status, 409);
  assert.equal(
    (await call("run", { id, target: "http://localhost:5000" })).status,
    400,
  );
  let changed = 1;
  const seen = [];
  const replay = async (request, origin, policy) => {
    seen.push([request, origin, policy]);
    if (request === 2) throw Error();
    return db
      .prepare("INSERT INTO reports(request_id,changed,payload) VALUES(?,?,?)")
      .run(request, changed, JSON.stringify({ after: { status: 200, ms: 12 } }))
      .lastInsertRowid;
  };
  assert.equal(
    (await call("run", { id, target, limit: -1 }, replay)).status,
    400,
  );
  assert.equal(seen.length, 0);
  const first = call("run", { id, target, limit: 10 }, replay);
  assert.equal((await call("run", { id, target }, replay)).status, 409);
  await first;
  assert.deepEqual(seen, [
    [2, target, rules],
    [1, target, rules],
  ]);
  changed = 0;
  await call("run", { id, target }, replay);
  const { runs } = await call("history", { id });
  assert.deepEqual(
    runs.map((r) => r.results.map((x) => x.state)),
    [
      ["Error", "Passed"],
      ["Error", "Changed"],
    ],
  );
  assert.equal(runs[0].results[1].ms, 12);
  assert.equal(runs[0].results[1].limit, null);
  assert.deepEqual(
    runs[1].results.map((r) => r.limit),
    [10, 10],
  );
  db.prepare("UPDATE regression_suites SET members=? WHERE id=?").run("[]", id);
  assert.equal((await call("run", { id, target }, replay)).status, 400);
  assert.equal(seen.length, 4);
  await call("delete", { id });
  assert.equal(db.prepare("SELECT count(*) n FROM regression_runs").get().n, 0);
  assert.equal(db.prepare("SELECT count(*) n FROM reports").get().n, 2);
});
