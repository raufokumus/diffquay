import { execFileSync } from "node:child_process";
import { localOrigin } from "./guard.mjs";
import { initial } from "./policy.mjs";
import { maxBytes, parseSuite } from "./suite-format.mjs";

import { existsSync, writeFileSync, statSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { setTimeout as wait } from "node:timers/promises";
import { suites } from "./suite-store.mjs";
import { runReport } from "./run-report.mjs";
import { initAutomation, summary } from "./automation.mjs";
import { outcome, validLimit } from "./suite-metrics.mjs";

const file = resolve(process.env.DIFFQUAY_DB || "../diffquay.db");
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

function portable(bundle, target, limit) {
  const bin = resolve(
    process.env.DIFFQUAY_BIN ||
      (process.platform === "win32" ? "../diffquay.exe" : "../diffquay"),
  );
  const env = { ...process.env };
  delete env.DIFFQUAY_WEBHOOK_URL;
  delete env.DIFFQUAY_GITHUB_TOKEN;
  delete env.DIFFQUAY_DB;
  const p = bundle.policy;
  const results = bundle.requests.map((before, i) => {
    const path = p?.mapping[i] ?? "";
    const {
      strict,
      ignore,
      maxChanges = 0,
    } = p
      ? { ...initial.defaults, ...p.doc.defaults, ...p.doc.endpoints[path] }
      : bundle.rules;
    const row = {
      id: i + 1,
      uri: before.uri,
      expected: before.status,
      limit,
      path,
      maxChanges,
      strict,
      excluded: ignore.length,
    };
    try {
      const { status, ms, changed } = JSON.parse(
        execFileSync(bin, ["report", "--portable", target], {
          input: JSON.stringify({ before, rules: { strict, ignore } }),
          timeout: 16000,
          env,
          windowsHide: true,
          stdio: ["pipe", "pipe", "pipe"],
        }),
      );
      if (
        ![status, ms, changed].every((n) => Number.isSafeInteger(n) && n >= 0)
      )
        throw Error();
      return {
        ...row,
        status,
        ms,
        changed,
        state: changed > maxChanges ? "Changed" : "Passed",
      };
    } catch {
      return { ...row, state: "Error" };
    }
  });
  const stats = summary("portable", null, results, "ci");
  return {
    results,
    delivery: "off",
    summary: {
      ...stats,
      version: bundle.version,
      suiteName: bundle.name,
      completedAt: new Date().toISOString(),
      ...(process.env.GITHUB_ACTIONS === "true" &&
      /^\d{1,20}$/.test(process.env.GITHUB_RUN_ID) &&
      /^\d{1,10}$/.test(process.env.GITHUB_RUN_ATTEMPT)
        ? {
            githubRunId: process.env.GITHUB_RUN_ID,
            attempt: process.env.GITHUB_RUN_ATTEMPT,
          }
        : {}),
      ...(p ? { policy: { name: p.name, revision: p.revision } } : {}),
      requests: results.map((r) => ({ ...r, outcome: outcome(r) })),
    },
  };
}

async function main() {
  const [cmd, ...args] = process.argv.slice(2);
  if (cmd === "worker" && !args.length) {
    const { DatabaseSync } = await import("node:sqlite");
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
  const limit = v.limit === undefined ? null : Number(v.limit);
  if (!validLimit(limit) || !localOrigin(v.target)) throw Error();
  let db, result;
  try {
    if (v.bundle) {
      if (!statSync(v.bundle).isFile() || statSync(v.bundle).size > maxBytes)
        throw Error();
      const text = new TextDecoder("utf-8", { fatal: true }).decode(
        readFileSync(v.bundle),
      );
      result = portable(parseSuite(text), v.target, limit);
    } else {
      const { DatabaseSync } = await import("node:sqlite");
      db = new DatabaseSync(file);
      result = await suites(
        db,
        { action: "run", id: Number(v.suite), target: v.target, limit },
        replay,
        "ci",
      );
    }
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
