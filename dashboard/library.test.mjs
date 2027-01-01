import assert from "node:assert/strict";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { guard, localOrigin } from "./app/guard.mjs";
import { library } from "./app/library.mjs";

test("store exact revisions, reopen after restart, search and remove independently", () => {
  const folder = mkdtempSync(join(tmpdir(), "dq-library-"));
  const path = join(folder, "test.db");
  let db = new DatabaseSync(path);
  try {
    const meta = { title: "Example's API", version: "1.0", operations: [{}] };
    const save = (spec) => library(db, "save", { spec }, meta);
    const first = save("source A");
    assert.equal(save("source A").duplicate, true);
    const second = save("source B");
    assert.notEqual(first.id, second.id);
    db.close();
    db = new DatabaseSync(path);
    const { items } = library(db, "list", { filter: "example's" });
    assert.equal(items.length, 2);
    assert.equal(items[0].source, undefined);
    assert.equal(library(db, "open", first).spec, "source A");
    assert.equal(library(db, "remove", first), null);
    library(db, "remove", { ...first, confirm: true });
    assert.equal(library(db, "open", first), undefined);
    assert.equal(library(db, "open", second).spec, "source B");
    for (let i = 0; i < 20; i++) save("variation" + i);
    assert.equal(library(db, "list", { page: 1 }).items.length, 1);
  } finally {
    db.close();
    rmSync(folder, { recursive: true, force: true });
  }
});
test("shared local request policy and input limits", () => {
  const check = (extra = {}) =>
    guard(
      new Request("http://localhost:4310", {
        method: "POST",
        headers: {
          host: "localhost:4310",
          origin: "http://localhost:4310",
          "content-type": "application/json",
          "content-length": "12",
          ...extra,
        },
      }),
      64,
    )?.status;
  assert.equal(check(), undefined);
  assert.equal(check({ origin: "http://localhost:4000" }), 403);
  assert.equal(check({ "sec-fetch-site": "cross-site" }), 403);
  assert.equal(check({ "content-length": "65" }), 413);
  assert.equal(check({ "content-type": "text/plain" }), 403);
  assert.equal(localOrigin("http://127.0.0.1:3000"), true);
  assert.equal(localOrigin("http://localhost:70000"), false);
  assert.equal(localOrigin("https://example.org"), false);
});
