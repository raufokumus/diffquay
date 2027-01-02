import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { importProfile, portableProfile } from "../dashboard/app/rules.mjs";
import { profiles } from "../dashboard/app/profiles.mjs";
import { suites } from "../dashboard/app/suite-store.mjs";
import { promisify } from "node:util";
import { execFile } from "node:child_process";

const bin = resolve(process.argv[2]);
const fixture = (name) => readFileSync("testdata/ci/" + name + ".json", "utf8");

function cli(args, expected) {
  return new Promise((done, reject) => {
    const child = spawn(bin, args, { timeout: 15000, windowsHide: true });
    child.stdin.end();
    let stdout = "",
      stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== expected)
        reject(
          new Error(
            args[0] + " expected " + expected + ", got " + code + " " + stderr,
          ),
        );
      else done(stdout.trim());
    });
  });
}

test("batch limits preserve findings and create one JUnit case per file", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "Batch CI "));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const paths = ["testdata/batch/before", "testdata/batch/after"];
  const args = [
    "diff",
    "--batch",
    "--json",
    "--profile",
    "testdata/ci/orders.json",
  ];
  const xml = join(dir, "suite.xml");
  await cli([...args, ...paths], 1);
  const result = JSON.parse(
    await cli(
      [...args, "--allow-changes", "orders.json=1", "--junit", xml, ...paths],
      0,
    ),
  );
  assert.equal(result.count, 1);
  assert.deepEqual(
    result.files.map((r) => r.status),
    ["allowed", "passed"],
  );
  const report = readFileSync(xml, "utf8");
  assert.match(report, /tests="2" failures="0"/);
  assert.equal(report.match(/<testcase /g).length, 2);
  await cli([...args, "--junit", xml, ...paths], 2);

  const policyFile = join(dir, "endpoint policy.json");
  const policy = JSON.parse(fixture("batch-policy"));
  const check = ["diff", "--batch", "--policy", policyFile];
  writeFileSync(policyFile, JSON.stringify(policy));
  const plan = JSON.parse(await cli([...check, "--preview", ...paths], 0));
  assert.deepEqual(
    plan.map((r) => [r.file, r.strict, r.maxChanges]),
    [
      ["orders.json", true, 1],
      ["users.json", false, 0],
    ],
  );
  const actual = await cli([...check, "--json", ...paths], 0);
  assert.deepEqual(JSON.parse(actual), result);
  policy.endpoints["orders.json"].maxChanges = 0;
  writeFileSync(policyFile, JSON.stringify(policy));
  await cli([...check, ...paths], 1);
  policy.endpoints["missing.json"] = {};
  writeFileSync(policyFile, JSON.stringify(policy));
  await cli([...check, "--preview", ...paths], 2);
});

test("portable rules agree across offline diff, legacy SQLite replay and saved reports", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "DiffQuay RC "));
  const file = join(dir, "orders profile.json"),
    dbPath = join(dir, "history.db");
  const db = new DatabaseSync(dbPath);
  let hits = 0,
    response = fixture("candidate");
  const server = createServer((req, res) => {
    hits++;
    res.setHeader("Content-Type", "application/json");
    res.end(response);
  });
  t.after(() => {
    server.close();
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const target = "http://127.0.0.1:" + server.address().port;
  const before = {
    uri: "/orders",
    status: 200,
    shape: JSON.parse(fixture("baseline")),
  };
  const old = JSON.stringify({ before, after: before, changes: [] });
  db.exec(
    "CREATE TABLE sessions(id INTEGER PRIMARY KEY, started TEXT DEFAULT CURRENT_TIMESTAMP,target TEXT NOT NULL); CREATE TABLE requests(id INTEGER PRIMARY KEY,session_id INTEGER NOT NULL,recorded TEXT DEFAULT CURRENT_TIMESTAMP,payload TEXT NOT NULL); CREATE TABLE reports(id INTEGER PRIMARY KEY,request_id INTEGER NOT NULL,target TEXT NOT NULL,changed INTEGER NOT NULL,created TEXT DEFAULT CURRENT_TIMESTAMP,payload TEXT NOT NULL)",
  );
  db.prepare("INSERT INTO sessions(id,target) VALUES(1,?)").run(target);
  db.prepare("INSERT INTO requests(id,session_id,payload) VALUES(1,1,?)").run(
    JSON.stringify(before),
  );
  db.prepare(
    "INSERT INTO reports(id,request_id,target,changed,payload) VALUES(1,1,?,0,?)",
  ).run(target, old);
  const { profile } = profiles(db, {
    action: "create",
    target,
    ...importProfile(fixture("orders")),
  });
  writeFileSync(
    file,
    JSON.stringify(portableProfile(profile.name, profile.rules)),
  );
  const offline = async (name, code) =>
    JSON.parse(
      await cli(
        [
          "diff",
          "--json",
          "--profile",
          file,
          "testdata/ci/baseline.json",
          "testdata/ci/" + name + ".json",
        ],
        code,
      ),
    );
  assert.equal((await offline("candidate", 0)).count, 0);
  const replay = [
    "replay",
    "--db",
    dbPath,
    "--target",
    target,
    "--profile",
    file,
  ];
  await cli(replay, 0);
  response = fixture("breaking");
  await cli(replay, 1);
  const report = ["report", dbPath, "1", target, "--profile", file];
  const id = await cli(report, 0);
  const saved = JSON.parse(
    db.prepare("SELECT payload FROM reports WHERE id=?").get(Number(id))
      .payload,
  );
  const paths = (await offline("breaking", 1)).changes.map((c) => c.path);
  assert.deepEqual(paths, ["$/items/0/quantity", "$/items/1/currency"]);
  assert.deepEqual(
    saved.changes.map((c) => c.split(" ")[0]),
    paths,
  );
  assert.deepEqual(saved.rules, profile.rules);
  assert.equal(
    db.prepare("SELECT payload FROM reports WHERE id=1").get().payload,
    old,
  );
  writeFileSync(file, JSON.stringify({ ...profile, target }));
  await cli(report, 2);
  await cli(replay, 2);
  assert.equal(hits, 3);
  assert.equal(db.prepare("SELECT count(*) AS n FROM reports").get().n, 2);

  const { id: suite } = await suites(db, {
    action: "create",
    name: "Orders",
    target,
    ids: [1],
    rules: profile.rules,
  });
  const env = {
    ...process.env,
    DIFFQUAY_DB: dbPath,
    DIFFQUAY_BIN: bin,
    DIFFQUAY_WEBHOOK_URL: "",
  };
  const args = [
    resolve("dashboard/app/suite-runner.mjs"),
    "run",
    "--target",
    target,
    "--suite",
    String(suite),
  ];
  const invoke = (extra = []) =>
    promisify(execFile)(process.execPath, [...args, ...extra], {
      env,
      timeout: 25000,
    });
  const xml = join(dir, "results.xml");
  await assert.rejects(
    invoke(["--junit", xml]),
    (e) => e.code === 1 && JSON.parse(e.stdout).status === "failed",
  );
  assert.match(readFileSync(xml, "utf8"), /failures="1"/);
  response = fixture("candidate");
  const pass = JSON.parse((await invoke()).stdout);
  assert.equal(pass.source, "ci");
  assert.equal(pass.status, "passed");
  await assert.rejects(invoke(["--limit", "-2"]), (e) => e.code === 2);
  assert.equal(hits, 5);
  const bundlePath = join(dir, "store suite.json");
  const { bundle } = await suites(db, { action: "export", id: suite });
  writeFileSync(bundlePath, JSON.stringify(bundle));
  const portable = await promisify(execFile)(
    process.execPath,
    [...args.slice(0, 4), "--bundle", bundlePath],
    { env: { ...env, DIFFQUAY_DB: join(dir, "missing.db") }, timeout: 25000 },
  );
  assert.equal(JSON.parse(portable.stdout).status, "passed");
  assert.equal(hits, 6);
  assert.equal(
    db.prepare("SELECT count(*) AS n FROM regression_runs").get().n,
    2,
  );
});
test("Portable v1 and v2 replay with SQLite disabled, including allowed and failing findings", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "dq-portable-"));
  const server = createServer((req, res) => {
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify(
        req.url === "/api/version"
          ? { version: "internal-value" }
          : { full_name: "internal-value", balance: "100" },
      ),
    );
  });
  t.after(() => {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const target = "http://127.0.0.1:" + server.address().port;
  const file = join(dir, "suite.json");
  async function run(bundle) {
    writeFileSync(file, JSON.stringify(bundle));
    const { stdout } = await promisify(execFile)(
      process.execPath,
      [
        "--no-experimental-sqlite",
        "dashboard/app/suite-runner.mjs",
        "run",
        "--target",
        target,
        "--bundle",
        file,
      ],
      { env: { ...process.env, DIFFQUAY_BIN: bin }, timeout: 30000 },
    );
    assert.doesNotMatch(stdout, /internal-value/);
    return JSON.parse(stdout);
  }
  assert.equal((await run(JSON.parse(fixture("store.suite")))).passed, 2);
  const v2 = JSON.parse(fixture("store.v2.suite"));
  const result = await run(v2);
  assert.equal(result.passed, 2);
  assert.equal(result.requests[1].changed, 1);
  assert.equal(result.requests[1].path, "users.json");
  v2.policy.doc.endpoints["users.json"].maxChanges = 0;
  await assert.rejects(
    run(v2),
    (e) =>
      e.code === 1 && JSON.parse(e.stdout).requests[1].outcome === "Changed",
  );
  v2.policy.doc.endpoints["users.json"].ignore = ["/balance"];
  assert.equal((await run(v2)).requests[1].changed, 0);
  v2.policy.mapping[1] = "unknown.json";
  await assert.rejects(run(v2), (e) => e.code === 2);
});
