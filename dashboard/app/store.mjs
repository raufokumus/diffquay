import { localOrigin } from "./guard.mjs";
import { scrub, redactPath } from "./privacy.mjs";
import { createHash } from "node:crypto";
import { summarize } from "./batch.mjs";
const hash = (x) => createHash("sha256").update(x).digest("hex");
export function save(db, data) {
  const { title, version, kind, target, rows, spec } = data;
  if (
    !["Single", "Batch"].includes(kind) ||
    typeof spec !== "string" ||
    !spec ||
    typeof title !== "string" ||
    typeof version !== "string" ||
    !localOrigin(target) ||
    !Array.isArray(rows) ||
    !rows.length ||
    (kind === "Single" && rows.length !== 1)
  )
    throw new TypeError("Invalid test");
  const items = rows.map(({ op, state, response, reason }) => {
    if (
      ![
        "Match",
        "Mismatch",
        "Skipped",
        "Error",
        "Unverified",
        "Cancelled",
      ].includes(state) ||
      !/^(GET|PUT|PATCH|POST|HEAD|OPTIONS|DELETE|TRACE)$/.test(op?.Method) ||
      typeof op.Path !== "string"
    )
      throw new TypeError("Invalid row");
    return {
      op: { Method: op.Method, Path: redactPath(op.Path) },
      state,
      reason: typeof reason === "string" ? scrub(reason).slice(0, 400) : "",
      response: response
        ? {
            Status: Number(response.Status),
            Millis: Number(response.Millis),
            Issues: response.Issues.slice(0, 30).map((x) =>
              scrub(x).slice(0, 500),
            ),
          }
        : undefined,
    };
  });
  const { score, coverage, counts } = summarize(items);
  const series = hash(
    JSON.stringify([
      hash(spec),
      kind,
      target,
      items.map((x) => [x.op.Method, x.op.Path]),
    ]),
  );
  db.exec(`CREATE TABLE IF NOT EXISTS validation_runs(
 id INTEGER PRIMARY KEY, created TEXT DEFAULT CURRENT_TIMESTAMP, series TEXT NOT NULL,
 title TEXT,version TEXT,kind TEXT,target TEXT,total INTEGER,score REAL,coverage REAL,stopped INTEGER,payload TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS validation_series ON validation_runs(series,id)`);
  const { lastInsertRowid: id } = db
    .prepare(
      "INSERT INTO validation_runs(series,title,version,kind,target,total,score,coverage,stopped,payload) VALUES(?,?,?,?,?,?,?,?,?,?)",
    )
    .run(
      series,
      scrub(title),
      scrub(version),
      kind,
      target,
      items.length,
      score,
      coverage,
      Number(counts.Cancelled > 0),
      JSON.stringify(items),
    );
  return { id, series };
}
export function history(db, series, id, offset = 0) {
  if (
    !db
      .prepare("SELECT 1 FROM sqlite_master WHERE name='validation_runs'")
      .get()
  )
    return { groups: [] };
  const groups = db
    .prepare(
      "SELECT series,title,version,kind,target,total,count(*) n,max(id) latest FROM validation_runs GROUP BY series ORDER BY latest DESC",
    )
    .all();
  const group = groups.find((g) => g.series === series) || groups[0];
  if (!group) return { groups };
  const runs = db
    .prepare(
      "SELECT id,created,score,coverage,stopped FROM validation_runs WHERE series=? ORDER BY id DESC LIMIT 30 OFFSET ?",
    )
    .all(group.series, offset);
  const active = runs.find((r) => r.id === id) || runs[0];
  const rows = active
    ? JSON.parse(
        db
          .prepare("SELECT payload FROM validation_runs WHERE id=?")
          .get(active.id).payload,
      )
    : [];
  return { groups, group, runs, active, rows, offset };
}
