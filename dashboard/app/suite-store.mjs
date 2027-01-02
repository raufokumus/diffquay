import {
  initPolicies,
  library,
  binding,
  resolvePolicy,
} from "./policy-store.mjs";
import { validLimit } from "./suite-metrics.mjs";
import { importSuite, exportSuite } from "./suite-transfer.mjs";
import { localOrigin } from "./guard.mjs";
import { ruleError } from "./rules.mjs";

import { automation, initAutomation, claim, complete } from "./automation.mjs";
const bad = (error, status = 400) => ({ error, status });
const valid = (id) => Number.isSafeInteger(id) && id > 0;
const columns =
  "id, session_id, recorded, json_extract(payload,'$.uri') uri, json_extract(payload,'$.status') status";
const eligible =
  "coalesce(json_extract(payload,'$.method'),'GET')='GET' AND NOT coalesce(json_extract(payload,'$.redacted'),0) AND instr(json_extract(payload,'$.uri'),'[redacted]')=0";

export async function suites(db, input, replay, source = "manual") {
  initAutomation(db);
  db.exec(`PRAGMA busy_timeout=2000;
 CREATE TABLE IF NOT EXISTS regression_suites(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT UNIQUE COLLATE NOCASE,target TEXT,members TEXT,rules TEXT);
 CREATE TABLE IF NOT EXISTS regression_runs(id INTEGER PRIMARY KEY AUTOINCREMENT,suite INTEGER,created TEXT DEFAULT CURRENT_TIMESTAMP,results TEXT);
 CREATE INDEX IF NOT EXISTS regression_history ON regression_runs(suite,id);`);
  const { action, id, name, target, ids, rules } = input || {};
  initPolicies(db);
  if (["policyList", "policySave", "policyRead"].includes(action))
    return library(db, input);
  if (action === "import") return importSuite(db, input.bundle, target);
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
        pin: binding(db, s.id),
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
  if (action === "bind" && target === suite.target)
    return claim(db, input, source);
  if (action === "export") {
    if (binding(db, id))
      return bad(
        "Portable v1 suites cannot include a policy. Export the policy separately and detach it before exporting this suite.",
      );
    try {
      return { bundle: exportSuite(db, suite) };
    } catch {
      return bad(
        "Cannot export. Check for missing or masked recordings, unsupported paths or a suite over 1 MiB.",
      );
    }
  }
  if (action === "history")
    return {
      runs: db
        .prepare(
          "SELECT r.id,r.created,r.results,coalesce(e.source,'manual') source,coalesce(e.delivery,'off') delivery FROM regression_runs r LEFT JOIN suite_events e ON e.run=r.id WHERE r.suite=? ORDER BY r.id DESC LIMIT 30",
        )
        .all(id)
        .map((r) => ({ ...r, results: JSON.parse(r.results) })),
      ...automation(db, id),
    };
  if (action === "delete") return claim(db, input, source);
  if (
    !["run", "configure"].includes(action) ||
    !localOrigin(target) ||
    target !== suite.target
  )
    return bad("Confirm the saved local target.");
  if (action === "configure") return claim(db, input, source);
  const requested = input.limit ?? null;
  if (!validLimit(requested))
    return bad(
      "Use a whole number from 1 to 60000 ms or leave the limit blank.",
    );
  const policy = JSON.parse(suite.rules);
  if (ruleError(policy)) return bad("Invalid saved rules.");
  const members = JSON.parse(suite.members);
  if (
    !Array.isArray(members) ||
    members.length < 1 ||
    members.length > 20 ||
    !members.every((m) => valid(m?.id)) ||
    new Set(members.map((m) => m.id)).size !== members.length
  )
    return bad("Invalid saved suite members.");
  const job = claim(db, input, source);
  if (!job.owner) return job;
  const { limit } = job;
  try {
    let applied;
    try {
      applied = resolvePolicy(db, binding(db, id), members);
    } catch {
      return bad("Saved policy unavailable. Check the suite binding.");
    }
    const results = [];
    for (const [index, member] of members.entries()) {
      const rule = applied?.[index];
      const metadata = rule ? { policy: rule } : {};
      try {
        const current = db
          .prepare(`SELECT ${columns} FROM requests WHERE id=? AND ${eligible}`)
          .get(member.id);
        if (
          !current ||
          current.uri !== member.uri ||
          current.status !== member.status ||
          current.recorded !== member.recorded ||
          current.session_id !== member.session_id
        )
          throw Error();
        const report = await replay(
          member.id,
          target,
          rule ? { strict: rule.strict, ignore: rule.ignore } : policy,
        );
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
          ...metadata,
          state: row.changed > (rule?.maxChanges ?? 0) ? "Changed" : "Passed",
        });
      } catch {
        results.push({ id: member.id, state: "Error", limit, ...metadata });
      }
    }
    return await complete(db, id, results, source, job.notify);
  } finally {
    db.prepare(
      "UPDATE suite_jobs SET owner=NULL,expires=NULL WHERE suite=? AND owner=?",
    ).run(id, job.owner);
  }
}
