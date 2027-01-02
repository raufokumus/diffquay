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
import { renderSummary } from "./app/suite-summary.mjs";
const pinned = {
  ...bundle,
  version: 2,
  policy: {
    name: "Mobile",
    revision: 7,
    doc: {
      version: 1,
      defaults: { strict: true },
      endpoints: { "orders.json": { maxChanges: 2 } },
    },
    mapping: ["orders.json", "", ""],
  },
};
test("v2 preserves the pinned revision and mappings without changing local policy history", async (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const save = (data) => suites(db, { action: "import", target, bundle: data });
  const { id } = await save(pinned);
  const exported = await suites(db, { action: "export", id });
  assert.deepEqual(exported.bundle, portableSuite(pinned));
  await save({ ...pinned, name: "Same" });
  assert.equal((await suites(db, { action: "policyList" })).versions.length, 1);
  const other = await save({
    ...pinned,
    name: "Other",
    policy: { ...pinned.policy, revision: 8 },
  });
  const copy = await suites(db, { action: "export", id: other.id });
  assert.notEqual(copy.bundle.policy.name, pinned.policy.name);
  assert.equal(copy.bundle.policy.revision, 8);
  assert.deepEqual(await suites(db, { action: "export", id }), exported);
});
test("v2 rejects ambiguous, unbound and invalid policies", () => {
  for (const patch of [
    { mapping: [] },
    { mapping: ["other", "", ""] },
    { doc: { version: 1, endpoints: {}, extra: true } },
    { revision: 0 },
    { revision: Number.MAX_SAFE_INTEGER },
    { target },
  ]) {
    assert.throws(() =>
      portableSuite({ ...pinned, policy: { ...pinned.policy, ...patch } }),
    );
  }
  assert.throws(() =>
    parseSuite(
      JSON.stringify(pinned).replace(
        '"revision":7',
        '"revision":2,"revision":7',
      ),
    ),
  );
  assert.throws(() => portableSuite({ ...pinned, version: 1 }));
});
test("Markdown summary isolates untrusted text and distinguishes errors, allowed and failed rows", () => {
  const row = {
    uri: "/a|<img>@org",
    path: "[link](url)",
    expected: 200,
    maxChanges: 2,
    strict: true,
    excluded: 1,
  };
  const text = renderSummary({
    version: 2,
    status: "error",
    policy: { name: "<b>team</b>", revision: 7 },
    passed: 1,
    total: 3,
    slow: 0,
    errors: 1,
    requests: [
      { ...row, id: 1, outcome: "Passed", changed: 2 },
      { ...row, id: 2, outcome: "Changed", changed: 3 },
      { ...row, id: 3, outcome: "Error" },
    ],
  });
  assert.match(text, /Failed requests: #2, #3 · Allowed changes: 2/);
  assert.match(text, /Allowed \|/);
  assert.doesNotMatch(text, /<img>|@org|<b>|\[link\]|a\|/);
});
