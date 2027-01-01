import { localOrigin } from "./guard.mjs";
import { ruleError } from "./rules.mjs";

export function profiles(db, input) {
  const { action, id, revision, target, name, rules } = input ?? {};
  const invalid = (error) => ({ error, status: 400 });
  const conflict = {
    error: "This profile changed or was deleted. Reopen Rules to refresh.",
    status: 409,
  };
  if (!["list", "create", "update", "remove"].includes(action))
    return invalid("Unknown profile action.");
  if (action !== "list" && !localOrigin(target))
    return invalid("Enter a local replay target with a port.");
  if (action === "update" || action === "remove") {
    if (
      !Number.isSafeInteger(id) ||
      id < 1 ||
      !Number.isSafeInteger(revision) ||
      revision < 1
    )
      return invalid("Invalid profile revision.");
  }
  if (action === "create" || action === "update") {
    if (
      typeof name !== "string" ||
      !name.trim() ||
      name.length > 64 ||
      !name.isWellFormed() ||
      /[\u0000-\u001f\u007f]/.test(name)
    )
      return invalid("Use a profile name of 1–64 characters.");
    const error = ruleError(rules);
    if (error) return invalid(error);
  }
  db.exec(`PRAGMA busy_timeout=1500;
 CREATE TABLE IF NOT EXISTS replay_profiles (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 target TEXT NOT NULL,
 name TEXT NOT NULL,
 name_key TEXT NOT NULL,
 revision INTEGER NOT NULL DEFAULT 1,
 rules TEXT NOT NULL,
 UNIQUE(target,name_key)
 )`);
  if (action === "list") {
    const list = db
      .prepare(
        "SELECT id,target,name,revision,rules FROM replay_profiles ORDER BY target,name_key",
      )
      .all();
    return {
      list: list.map((row) => ({ ...row, rules: JSON.parse(row.rules) })),
    };
  }
  if (action === "remove") {
    const result = db
      .prepare(
        "DELETE FROM replay_profiles WHERE id=? AND target=? AND revision=?",
      )
      .run(id, target, revision);
    return result.changes ? { removed: id } : conflict;
  }
  const key = name.trim().normalize("NFC").toLowerCase();
  const payload = JSON.stringify({
    strict: rules.strict,
    ignore: [...new Set(rules.ignore)],
  });
  const args = [name.trim(), key, payload, target];
  try {
    const row =
      action === "create"
        ? db
            .prepare(
              "INSERT INTO replay_profiles(name,name_key,rules,target) VALUES(?,?,?,?) RETURNING id,revision",
            )
            .get(...args)
        : db
            .prepare(
              "UPDATE replay_profiles SET name=?,name_key=?,rules=?,revision=revision+1 WHERE target=? AND id=? AND revision=? RETURNING id,revision",
            )
            .get(...args, id, revision);
    return row
      ? {
          profile: {
            ...row,
            name: name.trim(),
            target,
            rules: JSON.parse(payload),
          },
        }
      : conflict;
  } catch (err) {
    if (err.errcode === 2067)
      return {
        error: "That name is already used for this target.",
        status: 409,
      };
    throw err;
  }
}
