import { createHash } from "node:crypto";
export function library(db, action, data, metadata) {
  db.exec(`PRAGMA busy_timeout=2000;
 CREATE TABLE IF NOT EXISTS contracts(
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 digest TEXT UNIQUE NOT NULL, title TEXT NOT NULL, version TEXT NOT NULL,
 operations INTEGER NOT NULL, source TEXT NOT NULL, created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
 )`);
  if (action === "save") {
    const { spec } = data;
    const digest = createHash("sha256").update(spec).digest("hex");
    const result = db
      .prepare(
        "INSERT INTO contracts(digest,title,version,operations,source) VALUES(?,?,?,?,?) ON CONFLICT(digest) DO NOTHING",
      )
      .run(
        digest,
        metadata.title,
        metadata.version,
        metadata.operations.length,
        spec,
      );
    return {
      duplicate: !result.changes,
      id: db.prepare("SELECT id FROM contracts WHERE digest=?").get(digest).id,
    };
  }
  if (action === "list") {
    const page =
      Number.isSafeInteger(data.page) && data.page >= 0 && data.page < 1000000
        ? data.page
        : 0;
    const term = String(data.filter || "").slice(0, 128);
    const items = db
      .prepare(
        "SELECT id,title,version,operations,created,substr(digest,1,10) revision FROM contracts WHERE instr(lower(title||' '||version),lower(?))>0 ORDER BY id DESC LIMIT 21 OFFSET ?",
      )
      .all(term, page * 20);
    return { items: items.slice(0, 20), more: items.length > 20 };
  }
  if (!Number.isSafeInteger(data.id) || data.id < 1) return null;
  if (action === "open")
    return db
      .prepare("SELECT source AS spec FROM contracts WHERE id=?")
      .get(data.id);
  if (action === "remove" && data.confirm === true)
    return db
      .prepare("DELETE FROM contracts WHERE id=? RETURNING id")
      .get(data.id);
  return null;
}
