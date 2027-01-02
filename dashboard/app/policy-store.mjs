import { initial, serialize, parsePolicy } from "./policy.mjs";
import { profileNameOK } from "./rules.mjs";

const bad = (error, status = 400) => ({ error, status });
export function initPolicies(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS policy_versions(
 id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL COLLATE NOCASE,
 revision INTEGER NOT NULL, created TEXT DEFAULT CURRENT_TIMESTAMP,
 document TEXT NOT NULL, UNIQUE(name,revision));
 CREATE TABLE IF NOT EXISTS suite_policies(
 suite INTEGER PRIMARY KEY REFERENCES regression_suites(id) ON DELETE CASCADE,
 version INTEGER NOT NULL REFERENCES policy_versions(id), mapping TEXT NOT NULL);`);
}
const columns = "id,name,revision,created";
function read(db, id) {
  if (!Number.isSafeInteger(id)) return null;
  const row = db
    .prepare("SELECT " + columns + ",document FROM policy_versions WHERE id=?")
    .get(id);
  if (!row) return null;
  const { document, ...meta } = row;
  return { ...meta, doc: parsePolicy(document) };
}
export function library(db, input) {
  const { action, name, version, head, doc } = input;
  if (action === "policyList")
    return {
      versions: db
        .prepare(
          "SELECT " +
            columns +
            " FROM policy_versions ORDER BY name,revision DESC",
        )
        .all(),
    };
  if (action === "policyRead")
    return read(db, version) ?? bad("Version unavailable.", 404);
  if (!profileNameOK(name)) return bad("Use a policy name of 1–64 characters.");
  let text;
  try {
    text = serialize(doc);
  } catch (e) {
    return bad(e.message);
  }
  db.exec("BEGIN IMMEDIATE");
  try {
    const latest = db
      .prepare(
        "SELECT id,name,revision FROM policy_versions WHERE name=? ORDER BY revision DESC LIMIT 1",
      )
      .get(name.trim());
    if ((latest?.id ?? null) !== head)
      return bad(
        "Name in use or newer revision available. Refresh the library and reopen the latest version.",
        409,
      );
    if (latest?.revision >= 2147483647)
      return bad("Revision limit reached. Save a copy under a new name.", 409);
    const id = db
      .prepare(
        "INSERT INTO policy_versions(name,revision,document) VALUES(?,?,?)",
      )
      .run(
        latest?.name ?? name.trim(),
        (latest?.revision ?? 0) + 1,
        text,
      ).lastInsertRowid;
    const saved = db
      .prepare("SELECT " + columns + " FROM policy_versions WHERE id=?")
      .get(id);
    db.exec("COMMIT");
    return saved;
  } finally {
    if (db.isTransaction) db.exec("ROLLBACK");
  }
}
export function binding(db, id) {
  const row = db
    .prepare("SELECT version,mapping FROM suite_policies WHERE suite=?")
    .get(id);
  return row
    ? { version: row.version, mapping: JSON.parse(row.mapping) }
    : null;
}
export function resolvePolicy(db, pin, members) {
  if (!pin) return null;
  const saved = read(db, pin.version);
  if (
    !saved ||
    !Array.isArray(pin.mapping) ||
    pin.mapping.length !== members.length
  )
    throw Error("Invalid policy binding.");
  const { doc, name, revision, id } = saved;
  return pin.mapping.map((path) => {
    if (
      typeof path !== "string" ||
      (path !== "" && !Object.hasOwn(doc.endpoints, path))
    )
      throw Error("Unknown endpoint.");
    return {
      name,
      revision,
      version: id,
      path,
      ...initial.defaults,
      ...doc.defaults,
      ...doc.endpoints[path],
    };
  });
}
// Called inside the same transaction as the suite job lock.
export function bind(db, suite, input) {
  const { version, mapping } = input;
  if (version === null)
    db.prepare("DELETE FROM suite_policies WHERE suite=?").run(suite.id);
  else {
    try {
      resolvePolicy(db, { version, mapping }, JSON.parse(suite.members));
    } catch {
      return bad(
        "Choose a saved policy version and a valid rule for each request.",
      );
    }
    db.prepare(
      "INSERT OR REPLACE INTO suite_policies(suite,version,mapping) VALUES(?,?,?)",
    ).run(suite.id, version, JSON.stringify(mapping));
  }
  return {};
}
