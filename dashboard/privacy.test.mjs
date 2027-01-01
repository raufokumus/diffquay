import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { save } from "./app/store.mjs";
import { preview, redactPath } from "./app/privacy.mjs";
import { render } from "./app/export.mjs";

test("nested preview hides all scalar values and recognizes sensitive subtrees", () => {
  const body = {
    name: "Example",
    items: [
      {
        api_key: "private123",
        password: "pass123",
        other: "user@example.net",
        id: 33,
      },
    ],
    token: { nested: "secret" },
  };
  const masked = preview(JSON.stringify(body));
  assert.equal(masked.count, 4);
  assert.doesNotMatch(
    masked.value,
    /Example|private123|pass123|user@example.net|33|secret/,
  );
  assert.equal(redactPath("/token/private123"), "/token/[redacted]");
  assert.equal(redactPath("/users/user%40example.net"), "/users/[redacted]");
});
test("history and exports do not retain submitted bodies or recognized diagnostic secrets", () => {
  const db = new DatabaseSync(":memory:");
  const row = {
    state: "Mismatch",
    op: { Method: "PATCH", Path: "/token/private123" },
    response: {
      Status: 200,
      Millis: 3,
      Issues: ["Bearer private123", "user@example.net"],
      body: "secret",
    },
  };
  save(db, {
    rows: [row],
    target: "http://localhost:3000",
    title: "user@example.net",
    version: "1",
    kind: "Single",
    spec: "secret",
  });
  const data = db.prepare("SELECT * FROM validation_runs").get();
  assert.doesNotMatch(
    JSON.stringify(data) + render(data, []),
    /user@example.net|private123|secret/,
  );
  db.close();
});
