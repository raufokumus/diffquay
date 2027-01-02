import { binding, library } from "./policy-store.mjs";
import { serialize } from "./policy.mjs";
import { portableSuite } from "./suite-format.mjs";
import { localOrigin } from "./guard.mjs";

export function exportSuite(db, suite) {
  const find = db.prepare(
    "SELECT session_id,recorded,payload FROM requests WHERE id=?",
  );
  const requests = JSON.parse(suite.members).map((m) => {
    const record = find.get(m.id);
    if (
      !record ||
      record.recorded !== m.recorded ||
      record.session_id !== m.session_id
    )
      throw Error("Recording unavailable.");
    const row = JSON.parse(record.payload);
    if (row.redacted || row.uri !== m.uri || row.status !== m.status)
      throw Error("Recording changed or masked.");
    const { uri, status, method = "GET" } = row;
    return {
      uri,
      status,
      method,
      ...(Object.hasOwn(row, "shape") ? { shape: row.shape } : {}),
    };
  });
  const pin = binding(db, suite.id);
  let policy;
  if (pin) {
    const { name, revision, doc } = library(db, {
      action: "policyRead",
      version: pin.version,
    });
    policy = { name, revision, doc, mapping: pin.mapping };
  }
  return portableSuite({
    kind: "diffquay.suite",
    version: policy ? 2 : 1,
    ...(policy ? { policy } : {}),
    name: suite.name,
    rules: JSON.parse(suite.rules),
    requests,
  });
}

export function importSuite(db, data, target) {
  if (!localOrigin(target))
    return { error: "Enter a local target with a port.", status: 400 };
  let suite;
  try {
    suite = portableSuite(data);
  } catch (e) {
    return { error: e.message, status: 400 };
  }
  db.exec("BEGIN IMMEDIATE");
  try {
    if (
      db.prepare("SELECT 1 FROM regression_suites WHERE name=?").get(suite.name)
    )
      return { error: "Choose a different suite name.", status: 409 };
    db.exec(`CREATE TABLE IF NOT EXISTS sessions(id INTEGER PRIMARY KEY, started TEXT DEFAULT CURRENT_TIMESTAMP,target TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS requests(id INTEGER PRIMARY KEY,session_id INTEGER NOT NULL REFERENCES sessions(id),recorded TEXT DEFAULT CURRENT_TIMESTAMP,payload TEXT NOT NULL);`);
    const session = db
      .prepare(
        "INSERT INTO sessions(target,started) VALUES(?,CURRENT_TIMESTAMP)",
      )
      .run(target).lastInsertRowid;
    const insert = db.prepare(
      "INSERT INTO requests(session_id,recorded,payload) VALUES(?,CURRENT_TIMESTAMP,?) RETURNING id,session_id,recorded",
    );
    const members = suite.requests.map((r) => ({
      ...insert.get(session, JSON.stringify({ ...r, ms: 0 })),
      uri: r.uri,
      status: r.status,
    }));
    const id = db
      .prepare(
        "INSERT INTO regression_suites(name,target,members,rules) VALUES(?,?,?,?)",
      )
      .run(
        suite.name,
        target,
        JSON.stringify(members),
        JSON.stringify(suite.rules),
      ).lastInsertRowid;
    if (suite.policy) {
      const { name, revision, doc, mapping } = suite.policy;
      const text = serialize(doc);
      // Never append an untrusted revision to an existing local policy.
      const existing = db
        .prepare(
          "SELECT id FROM policy_versions WHERE name=? AND revision=? AND document=?",
        )
        .get(name, revision, text);
      let version = existing?.id;
      if (!version) {
        let label = name;
        if (
          db.prepare("SELECT 1 FROM policy_versions WHERE name=?").get(name)
        ) {
          const suffix = " (suite " + id + ")";
          label = name.slice(0, 64 - suffix.length).toWellFormed() + suffix;
          if (
            db.prepare("SELECT 1 FROM policy_versions WHERE name=?").get(label)
          )
            return {
              status: 409,
              error: "Policy name conflict. Rename the policy in the bundle.",
            };
        }
        version = db
          .prepare(
            "INSERT INTO policy_versions(name,revision,document) VALUES(?,?,?)",
          )
          .run(label, revision, text).lastInsertRowid;
      }
      db.prepare("INSERT INTO suite_policies VALUES(?,?,?)").run(
        id,
        version,
        JSON.stringify(mapping),
      );
    }
    db.exec("COMMIT");
    return { id };
  } finally {
    if (db.isTransaction) db.exec("ROLLBACK");
  }
}
