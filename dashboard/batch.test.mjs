import test from "node:test";
import assert from "node:assert/strict";
import { plan, execute, summarize } from "./app/batch.mjs";
const get = { Method: "GET", Params: [], Path: "/a" };
const collection = [
  get,
  { ...get, Method: "POST" },
  { ...get, Path: "/b/{id}", Params: ["id"] },
  get,
  get,
  get,
];
test("distinguishes mismatches, errors, skipped and unknown bodies", async () => {
  const jobs = plan(collection, {});
  let calls = 0;
  const rows = await execute(
    jobs,
    async () => {
      calls++;
      if (calls === 1) throw Error("offline");
      if (calls === 2) return { Checked: false, Issues: ["HTTP status"] };
      return { Checked: calls === 3, Issues: [] };
    },
    () => {},
    () => false,
  );
  assert.equal(calls, 4);
  assert.deepEqual(
    rows.map((r) => r.state),
    ["Error", "Skipped", "Skipped", "Mismatch", "Match", "Unverified"],
  );
  assert.equal(summarize(rows).score, 50);
  assert.equal(summarize(rows).coverage, 33.3);
});
test("missing inputs do not produce a perfect score", () => {
  assert.equal(summarize(plan(collection, {})).score, null);
  assert.equal(
    plan(collection, { "/b/{id}": { id: "42" } })[2].state,
    "Pending",
  );
});
test("stop preserves completed results and cancels pending calls", async () => {
  let stop = false;
  const rows = await execute(
    plan([get, get], {}),
    async () => {
      stop = true;
      return { Checked: true, Issues: [] };
    },
    () => {},
    () => stop,
  );
  assert.equal(rows[1].state, "Cancelled");
  assert.equal(summarize(rows).coverage, 50);
});
