import { test } from "node:test";
import assert from "node:assert/strict";
import {
  metrics,
  plot,
  validLimit,
  slow,
  outcome,
  difference,
} from "./app/suite-metrics.mjs";
import { suiteReport } from "./app/suite-report.mjs";
import { DatabaseSync } from "node:sqlite";

test("Limits are inclusive, errors lower pass rate and gaps are not zeroes", () => {
  for (const n of [0, -1, 1.2, 60001, "10", false])
    assert.equal(validLimit(n), false);
  for (const n of [1, 60000, null]) assert.ok(validLimit(n));
  const row = { state: "Passed", ms: 10, limit: 10 };
  assert.equal(slow(row), false);
  assert.equal(outcome({ ...row, ms: 11 }), "Slow");
  const current = metrics({
    id: 1,
    results: [row, { ...row, state: "Changed", ms: 20 }, { state: "Error" }],
  });
  assert.deepEqual(current, {
    id: 1,
    total: 3,
    passed: 1,
    rate: 33.3,
    limit: 10,
    mean: 15,
    p95: 20,
    slow: 1,
  });
  const missing = metrics({ id: 2, results: [{ state: "Error" }] });
  assert.equal(missing.rate, 0);
  assert.equal(missing.mean, null);
  assert.equal(missing.p95, null);
  assert.equal(plot([current, missing], "mean")[1].y, null);
  assert.equal(difference(current, missing, "rate"), "+33.3 pp");
  const legacy = metrics({
    results: Array.from({ length: 20 }, (_, ms) => ({ ms, state: "Passed" })),
  });
  assert.equal(legacy.p95, 18);
  assert.equal(legacy.mean, 9.5);
  assert.equal(legacy.rate, 100);
});

test("Report uses the selected suite and earlier baseline, escapes paths and excludes future runs", (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(
    "CREATE TABLE regression_suites(id,name,target,members); CREATE TABLE regression_runs(id,suite,created,results)",
  );
  db.prepare("INSERT INTO regression_suites VALUES(1,?,?,?)").run(
    "<script>",
    "http://localhost:4000",
    JSON.stringify([{ id: 1, uri: "/a&b" }]),
  );
  for (const [id, suite, ms, limit] of [
    [1, 1, 5, null],
    [2, 2, 77, null],
    [3, 1, 20, 10],
    [4, 1, 999, null],
  ]) {
    db.prepare("INSERT INTO regression_runs VALUES(?,?, 'now',?)").run(
      id,
      suite,
      JSON.stringify([{ id: 1, ms, limit, state: "Passed" }]),
    );
  }
  assert.equal(suiteReport(db, 3, 2), null);
  assert.equal(suiteReport(db, 3, 4), null);
  const html = suiteReport(db, 3, 1);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /a&amp;b/);
  assert.match(html, /Baseline #1/);
  assert.match(html, /Limits differ/);
  assert.match(html, /Slow/);
  assert.match(html, /\+15 ms/);
  assert.doesNotMatch(html, /<script|999 ms|NaN|undefined/);
});
