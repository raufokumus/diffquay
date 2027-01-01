import { validLimit } from "./suite-metrics.mjs";
import { localOrigin } from "./guard.mjs";
import { ruleError } from "./rules.mjs";

const running = new Set();
const bad = (error, status = 400) => ({ error, status });
const valid = (id) => Number.isSafeInteger(id) && id > 0;
const columns =
  "id, session_id, recorded, json_extract(payload,'$.uri') uri, json_extract(payload,'$.status') status";
const eligible =
  "coalesce(json_extract(payload,'$.method'),'GET')='GET' AND NOT coalesce(json_extract(payload,'$.redacted'),0) AND instr(json_extract(payload,'$.uri'),'[redacted]')=0";

export async function suites(db, input, replay) {
  db.exec(`PRAGMA busy_timeout=2000;
 CREATE TABLE IF NOT EXISTS regression_suites(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT UNIQUE COLLATE NOCASE,target TEXT,members TEXT,rules TEXT);
 CREATE TABLE IF NOT EXISTS regression_runs(id INTEGER PRIMARY KEY AUTOINCREMENT,suite INTEGER,created TEXT DEFAULT CURRENT_TIMESTAMP,results TEXT);
 CREATE INDEX IF NOT EXISTS regression_history ON regression_runs(suite,id);`);
  const { action, id, name, target, ids, rules } = input || {};
  const hasRequests = db
    .prepare(
      "SELECT 1 FROM sqlite_master WHERE type='table' AND name='requests'",
    )
    .get();
  if (action === "list") {
    const list = db
      .prepare(
        "SELECT id,name,target,members,rules FROM regression_suites ORDER BY id DESC",
      )
      .all()
      .map((s) => ({
        ...s,
        members: JSON.parse(s.members),
        rules: JSON.parse(s.rules),
      }));
    const records = hasRequests
      ? db
          .prepare(
            `SELECT ${columns} FROM requests WHERE ${eligible} ORDER BY id DESC LIMIT 300`,
          )
          .all()
      : [];
    return { list, records };
  }
  if (action === "create") {
    if (
      typeof name !== "string" ||
      !name.trim() ||
      name.length > 64 ||
      !localOrigin(target) ||
      ruleError(rules) ||
      !Array.isArray(ids) ||
      !ids.length ||
      ids.length > 20 ||
      !ids.every(valid) ||
      new Set(ids).size !== ids.length
    )
      return bad("Enter a name, local target and 1–20 unique GET recordings.");
    if (
      db
        .prepare("SELECT 1 FROM regression_suites WHERE name=?")
        .get(name.trim())
    )
      return bad("Choose a different suite name.", 409);
    if (!hasRequests) return bad("No recordings available.");
    const find = db.prepare(
      `SELECT ${columns} FROM requests WHERE id=? AND ${eligible}`,
    );
    const members = ids.map((i) => find.get(i));
    if (members.some((m) => !m))
      return bad("Choose only unmasked GET recordings.");
    const result = db
      .prepare(
        "INSERT INTO regression_suites(name,target,members,rules) VALUES(?,?,?,?)",
      )
      .run(name.trim(), target, JSON.stringify(members), JSON.stringify(rules));
    return { id: result.lastInsertRowid };
  }
  if (!valid(id)) return bad("Select a suite.");
  const suite = db
    .prepare("SELECT * FROM regression_suites WHERE id=?")
    .get(id);
  if (!suite) return bad("Suite unavailable.", 404);
  if (action === "history")
    return {
      runs: db
        .prepare(
          "SELECT id,created,results FROM regression_runs WHERE suite=? ORDER BY id DESC LIMIT 30",
        )
        .all(id)
        .map((r) => ({ ...r, results: JSON.parse(r.results) })),
      running: running.has(id),
    };
  if (running.has(id)) return bad("Suite already running.", 409);
  if (action === "delete") {
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare("DELETE FROM regression_runs WHERE suite=?").run(id);
      db.prepare("DELETE FROM regression_suites WHERE id=?").run(id);
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
    return {};
  }
  if (action !== "run" || target !== suite.target || !localOrigin(target))
    return bad("Confirm the saved local target.");
  const { limit = null } = input;
  if (!validLimit(limit))
    return bad(
      "Use a whole number from 1 to 60000 ms or leave the limit blank.",
    );
  const policy = JSON.parse(suite.rules);
  if (ruleError(policy)) return bad("Invalid saved rules.");
  running.add(id);
  try {
    const results = [];
    for (const member of JSON.parse(suite.members)) {
      try {
        const current = db
          .prepare(`SELECT ${columns} FROM requests WHERE id=? AND ${eligible}`)
          .get(member.id);
        if (
          !current ||
          current.uri !== member.uri ||
          current.recorded !== member.recorded ||
          current.session_id !== member.session_id
        )
          throw Error();
        const report = await replay(member.id, target, policy);
        const row = db
          .prepare(
            "SELECT changed,json_extract(payload,'$.after.status') status,json_extract(payload,'$.after.ms') ms FROM reports WHERE id=? AND request_id=?",
          )
          .get(report, member.id);
        if (!row) throw Error();
        results.push({
          id: member.id,
          report,
          limit,
          ...row,
          state: row.changed ? "Changed" : "Passed",
        });
      } catch {
        results.push({ id: member.id, state: "Error", limit });
      }
    }
    db.prepare("INSERT INTO regression_runs(suite,results) VALUES(?,?)").run(
      id,
      JSON.stringify(results),
    );
    return { results };
  } finally {
    running.delete(id);
  }
}
