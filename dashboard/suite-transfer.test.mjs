import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { parseSuite, portableSuite, maxBytes } from "./app/suite-format.mjs";
import { suites } from "./app/suite-store.mjs";
const target = "http://localhost:4000";
const request = {
  uri: "/orders",
  method: "GET",
  status: 200,
  shape: { items: [{ id: 42, paid: true, name: "secret" }] },
};
const bundle = {
  version: 1,
  kind: "diffquay.suite",
  name: "Orders",
  rules: { strict: true, ignore: ["/items/*/id"] },
  requests: [
    request,
    { uri: "/empty", method: "GET", status: 204 },
    { uri: "/null", method: "GET", status: 200, shape: null },
  ],
};

test("Portable suites round-trip independently of recording IDs and automation", async (t) => {
  const db = new DatabaseSync(":memory:"),
    other = new DatabaseSync(":memory:");
  t.after(() => {
    db.close();
    other.close();
  });
  const input = { action: "import", target, bundle };
  const { id } = await suites(db, input);
  assert.equal(id, 1);
  assert.equal((await suites(db, input)).status, 409);
  assert.equal(db.prepare("SELECT count(*) n FROM sessions").get().n, 1);
  assert.equal(
    (await suites(db, { ...input, target: "https://example.org" })).status,
    400,
  );
  await suites(db, {
    action: "configure",
    id,
    target,
    minutes: 10,
    budget: 50,
    notify: "off",
  });
  const result = await suites(db, { action: "export", id });
  assert.deepEqual(result.bundle.requests[0].shape, {
    items: [{ id: 0, paid: false, name: "" }],
  });
  assert.ok(!("shape" in result.bundle.requests[1]));
  assert.equal(result.bundle.requests[2].shape, null);
  assert.doesNotMatch(
    JSON.stringify(result.bundle),
    /secret|localhost|budget|notify|session_id/,
  );
  const copy = await suites(other, {
    ...input,
    bundle: result.bundle,
    target: "http://127.0.0.1:9000",
  });
  const history = await suites(other, { action: "history", id: copy.id });
  assert.equal(history.minutes, 0);
  assert.equal(history.notify, "off");
  assert.equal(history.runs.length, 0);
  assert.deepEqual(
    await suites(other, { action: "export", id: copy.id }),
    result,
  );
  db.exec("DELETE FROM requests WHERE id=1");
  assert.equal((await suites(db, { action: "export", id })).status, 400);
});
test("Import rejects unknown capabilities and unsafe paths before saving", () => {
  for (const patch of [
    { version: 2 },
    { target },
    { notify: "all" },
    { requests: [] },
    { requests: Array(21).fill(request) },
    { rules: { strict: false, ignore: ["BAD"] } },
  ])
    assert.throws(() => portableSuite({ ...bundle, ...patch }));
  for (const extra of [
    { method: "POST" },
    { body: {} },
    { status: 0 },
    ...[
      "//host",
      "/a?x",
      "/../path",
      "/%2e%2e",
      "/%2F",
      "/[redacted]",
      "/a#b",
      "/bad%",
      "/token/secret",
      "/users/123456789123456",
      "/users/user%40example.com",
    ].map((uri) => ({ uri })),
  ])
    assert.throws(() =>
      portableSuite({ ...bundle, requests: [{ ...request, ...extra }] }),
    );
  assert.throws(() => parseSuite(" ".repeat(maxBytes + 1)));
  assert.throws(() => parseSuite("bad JSON"));
});
