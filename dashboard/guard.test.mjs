import test from "node:test";
import assert from "node:assert/strict";
import { guard, localOrigin } from "./app/guard.mjs";

test("Dashboard POSTs require a same-origin, size-bounded JSON request", () => {
  const host = "127.0.0.1:4311";
  const send = (patch) =>
    guard(
      {
        method: "POST",
        headers: new Headers({
          host,
          origin: "http://" + host,
          "content-type": "application/json",
          "content-length": "12",
          ...patch,
        }),
      },
      12,
    );
  assert.equal(send({}), null);
  for (const patch of [
    { host: "example.org" },
    { origin: "http://localhost:4311" },
    { "sec-fetch-site": "cross-site" },
    { "content-type": "text/plain" },
  ])
    assert.equal(send(patch).status, 403);
  assert.equal(send({ "content-length": "13" }).status, 413);
});
test("Replay origins require loopback HTTP with an explicit port", () => {
  for (const value of ["http://localhost:1", "http://127.0.0.1:65535"])
    assert.ok(localOrigin(value));
  for (const value of [
    "http://example.org:80",
    "http://localhost:0",
    "http://localhost:65536",
    "http://localhost:4000/path",
    "https://localhost:4000",
  ])
    assert.equal(localOrigin(value), false);
});
