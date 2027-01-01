import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { save, history } from "./app/store.mjs";
test("validation history separates scope and target, drops values, preserves nulls and pages", () => {
  const db = new DatabaseSync(":memory:");
  const row = {
    op: { Method: "GET", Path: "/user/{id}" },
    params: { id: "secret" },
    state: "Match",
    response: { Issues: [], Status: 200, Millis: 1, body: "secret" },
  };
  const d = {
    title: "API",
    version: "1",
    spec: "secret",
    kind: "Batch",
    target: "http://localhost:3000",
    rows: [row],
  };
  assert.equal(history(db).groups.length, 0);
  const first = save(db, d);
  for (let i = 0; i < 30; i++)
    save(db, { ...d, rows: [{ ...row, state: "Error" }] });
  for (const change of [
    { kind: "Single" },
    { target: "http://localhost:4000" },
    { spec: "different" },
    { rows: [row, row] },
  ])
    assert.notEqual(save(db, { ...d, ...change }).series, first.series);
  const recent = history(db, first.series);
  assert.equal(recent.active.score, null);
  assert.equal(recent.runs.length, 30);
  const old = history(db, first.series, first.id, 30);
  assert.equal(old.active.score, 100);
  assert.equal(JSON.stringify(old).includes("secret"), false);
  db.close();
});
