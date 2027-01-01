import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createServer } from "node:http";
import { suites } from "./app/suite-store.mjs";

test("Automation claims due runs once and keeps webhook delivery separate from replay", async (t) => {
  const db = new DatabaseSync(":memory:");
  const before = process.env.DIFFQUAY_WEBHOOK_URL;
  const received = [];
  const server = createServer(async (req, res) => {
    let data = "";
    for await (const chunk of req) data += chunk;
    received.push(JSON.parse(data));
    if (req.url === "/redirect")
      res.writeHead(302, { location: "/unexpected" });
    else res.writeHead(204);
    res.end();
  });
  t.after(() => {
    db.close();
    server.close();
    if (before === undefined) delete process.env.DIFFQUAY_WEBHOOK_URL;
    else process.env.DIFFQUAY_WEBHOOK_URL = before;
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const receiver = "http://127.0.0.1:" + server.address().port;
  process.env.DIFFQUAY_WEBHOOK_URL = receiver;
  db.exec(`CREATE TABLE requests(id INTEGER PRIMARY KEY,session_id,recorded,payload);
 INSERT INTO requests VALUES(1,1,'now','{"uri":"/private","status":200}');
 CREATE TABLE reports(id INTEGER PRIMARY KEY,request_id,changed,payload);
 INSERT INTO reports VALUES(1,1,0,'{"after":{"status":200,"ms":12}}')`);
  const target = "http://localhost:4000";
  const { id } = await suites(db, {
    action: "create",
    name: "private",
    target,
    ids: [1],
    rules: { strict: false, ignore: [] },
  });
  const save = (extra = {}) =>
    suites(db, {
      action: "configure",
      id,
      target,
      minutes: 1,
      budget: 10,
      notify: "failed",
      ...extra,
    });
  const run = (source = "scheduled") =>
    suites(db, { action: "run", id, target }, async () => 1, source);
  const due = () => db.exec("UPDATE suite_jobs SET due=1");
  assert.equal((await save({ minutes: -1 })).status, 400);
  assert.equal((await save({ minutes: 1.5 })).status, 400);
  assert.equal((await save()).automation.minutes, 1);
  assert.equal((await run()).skipped, true);
  due();
  const result = await run();
  assert.equal(result.delivery, "sent");
  assert.equal(result.summary.slow, 1);
  assert.equal((await run()).skipped, true);
  assert.equal((await run("manual")).delivery, "off");
  assert.equal(received.length, 1);
  assert.doesNotMatch(JSON.stringify(received), /private|localhost|uri|target/);
  process.env.DIFFQUAY_WEBHOOK_URL = receiver + "/redirect";
  await save({ minutes: 0, notify: "all" });
  assert.equal((await run()).skipped, true);
  const ci = await run("ci");
  assert.equal(ci.delivery, "failed");
  assert.equal(ci.summary.status, "passed");
  assert.equal(received.length, 2);
  const { runs } = await suites(db, { action: "history", id });
  assert.deepEqual(
    runs.map((r) => r.source),
    ["ci", "manual", "scheduled"],
  );
  process.env.DIFFQUAY_WEBHOOK_URL = "http://example.org";
  assert.equal((await save()).status, 400);
  await suites(db, { action: "delete", id });
  assert.equal(db.prepare("SELECT COUNT(*) n FROM suite_jobs").get().n, 0);
});
