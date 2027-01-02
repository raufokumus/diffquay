import { bind } from "./policy-store.mjs";
import { randomUUID } from "node:crypto";
import { metrics, validLimit } from "./suite-metrics.mjs";

export function initAutomation(db) {
  db.exec(`PRAGMA busy_timeout=2000;
 CREATE TABLE IF NOT EXISTS suite_jobs(suite INTEGER PRIMARY KEY,minutes INTEGER DEFAULT 0,budget INTEGER,notify TEXT DEFAULT 'off',due INTEGER,owner TEXT,expires INTEGER);
 CREATE TABLE IF NOT EXISTS suite_events(run INTEGER PRIMARY KEY,source TEXT,delivery TEXT);
 CREATE TABLE IF NOT EXISTS suite_worker(id INTEGER PRIMARY KEY,heartbeat INTEGER);`);
}

function destination() {
  try {
    const u = new URL(process.env.DIFFQUAY_WEBHOOK_URL);
    if (u.username || u.password || u.hash) return null;
    if (
      u.protocol === "https:" ||
      (u.protocol === "http:" && u.hostname === "127.0.0.1")
    )
      return u;
  } catch {}
  return null;
}

export function automation(db, id) {
  const job = db
    .prepare(
      "SELECT minutes,budget,notify,due,expires FROM suite_jobs WHERE suite=?",
    )
    .get(id);
  const worker = db
    .prepare("SELECT heartbeat FROM suite_worker WHERE id=1")
    .get();
  return {
    minutes: job?.minutes ?? 0,
    budget: job?.budget ?? null,
    notify: job?.notify ?? "off",
    due: job?.due ?? null,
    running: job?.expires > Date.now(),
    online: worker?.heartbeat > Date.now() - 45000,
    configured: !!destination(),
  };
}

// Keep the claim and schedule advance atomic across Next.js, CI and workers.
export function claim(db, input, source) {
  const { action, id, minutes, budget, notify } = input;
  const now = Date.now();
  db.exec("BEGIN IMMEDIATE");
  try {
    const suite = db
      .prepare("SELECT * FROM regression_suites WHERE id=?")
      .get(id);
    if (!suite) return { error: "Suite unavailable.", status: 404 };
    const job = automation(db, id);
    if (job.running) return { error: "Suite already running.", status: 409 };
    if (action === "bind") {
      const result = bind(db, suite, input);
      if (!result.error) db.exec("COMMIT");
      return result;
    }
    if (action === "delete") {
      db.prepare(
        "DELETE FROM suite_events WHERE run IN (SELECT id FROM regression_runs WHERE suite=?)",
      ).run(id);
      for (const table of ["suite_jobs", "regression_runs", "suite_policies"])
        db.prepare("DELETE FROM " + table + " WHERE suite=?").run(id);
      db.prepare("DELETE FROM regression_suites WHERE id=?").run(id);
      db.exec("COMMIT");
      return {};
    }
    if (input.target !== suite.target)
      return { error: "Confirm the saved target.", status: 400 };
    if (action === "configure") {
      if (
        !Number.isInteger(minutes) ||
        minutes < 0 ||
        minutes > 10080 ||
        !validLimit(budget) ||
        !["off", "failed", "all"].includes(notify) ||
        (notify !== "off" && !job.configured)
      )
        return {
          error: "Check interval, limit and webhook configuration.",
          status: 400,
        };
      db.prepare(
        "INSERT OR REPLACE INTO suite_jobs(suite,minutes,budget,notify,due) VALUES(?,?,?,?,?)",
      ).run(
        id,
        minutes,
        budget,
        notify,
        minutes ? now + minutes * 60000 : null,
      );
      db.exec("COMMIT");
      return { automation: automation(db, id) };
    }
    const scheduled = source === "scheduled";
    if (scheduled && (!job.due || job.due > now)) return { skipped: true };
    const owner = randomUUID();
    db.prepare("INSERT OR IGNORE INTO suite_jobs(suite) VALUES(?)").run(id);
    db.prepare(
      "UPDATE suite_jobs SET owner=?,expires=?,due=? WHERE suite=?",
    ).run(
      owner,
      now + 600000,
      scheduled ? now + job.minutes * 60000 : job.due,
      id,
    );
    db.exec("COMMIT");
    return {
      owner,
      notify: job.notify,
      limit: scheduled ? job.budget : (input.limit ?? null),
    };
  } finally {
    if (db.isTransaction) db.exec("ROLLBACK");
  }
}

export function summary(id, runId, results, source) {
  const { id: run, ...stats } = metrics({ id: runId, results });
  const errors = results.filter((r) => r.state === "Error").length;
  return {
    event: "suite.completed",
    suite: id,
    run,
    source,
    ...stats,
    errors,
    status: errors
      ? "error"
      : stats.passed === stats.total
        ? "passed"
        : "failed",
  };
}

export async function complete(db, id, results, source, notify) {
  db.exec("BEGIN IMMEDIATE");
  let data, delivery;
  try {
    const run = db
      .prepare("INSERT INTO regression_runs(suite,results) VALUES(?,?)")
      .run(id, JSON.stringify(results)).lastInsertRowid;
    data = summary(id, run, results, source);
    delivery =
      notify === "all" || (notify === "failed" && data.status !== "passed")
        ? "pending"
        : "off";
    db.prepare("INSERT INTO suite_events VALUES(?,?,?)").run(
      run,
      source,
      delivery,
    );
    db.exec("COMMIT");
  } finally {
    if (db.isTransaction) db.exec("ROLLBACK");
  }
  if (delivery === "pending") {
    delivery = "failed";
    try {
      const url = destination();
      if (url) {
        const res = await fetch(url, {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(5000),
          headers: { "content-type": "application/json" },
          body: JSON.stringify(data),
        });
        if (res.ok) delivery = "sent";
        await res.body?.cancel();
      }
    } catch {
      /* Never log webhook credentials or response content. */
    }
    db.prepare("UPDATE suite_events SET delivery=? WHERE run=?").run(
      delivery,
      data.run,
    );
  }
  return { results, summary: data, delivery };
}
