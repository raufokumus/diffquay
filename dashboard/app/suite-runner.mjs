import { tmpdir } from "node:os";
import { maxBytes, parseSuite } from "./suite-format.mjs";
import { DatabaseSync } from "node:sqlite";
import {
  existsSync,
  writeFileSync,
  statSync,
  readFileSync,
  mkdtempSync,
  rmSync,
} from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { setTimeout as wait } from "node:timers/promises";
import { suites } from "./suite-store.mjs";
import { runReport } from "./run-report.mjs";
import { initAutomation } from "./automation.mjs";
import { outcome } from "./suite-metrics.mjs";

let file = resolve(process.env.DIFFQUAY_DB || "../diffquay.db");
const replay = (...args) => runReport(file, ...args);

function junit({ summary: s, results }) {
  const cases = results.map((row) => {
    const state = outcome(row);
    const failure =
      state === "Passed"
        ? ""
        : state === "Error"
          ? '<error message="Replay unavailable"/>'
          : '<failure message="' + state + '"/>';
    return `<testcase classname="Suite.${s.suite}" name="GET #${row.id}" time="${(row.ms ?? 0) / 1000}">${failure}</testcase>`;
  });
  return `<testsuite name="DiffQuay" tests="${s.total}" failures="${s.total - s.passed - s.errors}" errors="${s.errors}">${cases.join("")}</testsuite>`;
}

async function tick(db) {
  if (
    !db.prepare("SELECT 1 FROM suite_jobs WHERE due<=? LIMIT 1").get(Date.now())
  )
    return;
  const rows = db
    .prepare(
      "SELECT j.suite id,s.target FROM suite_jobs j JOIN regression_suites s ON s.id=j.suite WHERE j.due<=? ORDER BY j.due",
    )
    .all(Date.now());
  for (const row of rows) {
    const result = await suites(
      db,
      { action: "run", ...row },
      replay,
      "scheduled",
    );
    if (result.summary)
      console.log(
        JSON.stringify({ ...result.summary, delivery: result.delivery }),
      );
    else if (result.error && result.status !== 409)
      console.error("Scheduled run rejected for suite", row.id);
  }
}

async function main() {
  const [cmd, ...args] = process.argv.slice(2);
  if (cmd === "worker" && !args.length) {
    const db = new DatabaseSync(file);
    initAutomation(db);
    const beat = () => {
      try {
        db.prepare("INSERT OR REPLACE INTO suite_worker VALUES(1,?)").run(
          Date.now(),
        );
      } catch {
        console.error("Scheduler heartbeat failed.");
      }
    };
    beat();
    setInterval(beat, 15000);
    for (;;) {
      try {
        await tick(db);
      } catch {
        console.error("Scheduler unavailable. Retrying.");
      }
      await wait(15000);
    }
  }
  if (cmd !== "run") throw Error();
  const { values: v } = parseArgs({
    args,
    options: {
      suite: { type: "string" },
      bundle: { type: "string" },
      target: { type: "string" },
      limit: { type: "string" },
      junit: { type: "string" },
    },
  });
  if (
    (v.bundle !== undefined
      ? !v.bundle || v.suite !== undefined
      : !/^[1-9]\d*$/.test(v.suite) || !existsSync(file)) ||
    !v.target ||
    (v.limit !== undefined && !/^\d+$/.test(v.limit))
  )
    throw Error();
  let dir, db;
  try {
    let id = Number(v.suite);
    if (v.bundle) {
      if (!statSync(v.bundle).isFile() || statSync(v.bundle).size > maxBytes)
        throw Error();
      const bundle = parseSuite(readFileSync(v.bundle, "utf8"));
      dir = mkdtempSync(resolve(tmpdir(), "diffquay-suite-"));
      file = resolve(dir, "suite.db");
      db = new DatabaseSync(file);
      const imported = await suites(db, {
        action: "import",
        target: v.target,
        bundle,
      });
      if (imported.error) throw Error();
      id = imported.id;
    } else db = new DatabaseSync(file);
    const result = await suites(
      db,
      {
        action: "run",
        id,
        target: v.target,
        limit: v.limit === undefined ? null : Number(v.limit),
      },
      replay,
      "ci",
    );
    if (result.error) {
      console.error(result.error);
      return 2;
    }
    if (v.junit !== undefined)
      writeFileSync(v.junit, junit(result), { flag: "wx" });
    console.log(
      JSON.stringify({ ...result.summary, delivery: result.delivery }),
    );
    return { passed: 0, failed: 1, error: 2 }[result.summary.status];
  } finally {
    db?.close();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
}
main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch(() => {
    console.error(
      "Check DIFFQUAY_DB, executable and output path. Usage: node app/suite-runner.mjs run (--suite ID | --bundle FILE) --target ORIGIN [--limit MS] [--junit NEW_FILE] | worker",
    );
    process.exitCode = 2;
  });
