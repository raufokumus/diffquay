import { test } from "node:test";
import assert from "node:assert/strict";
import { render } from "./app/export.mjs";
test("standalone report escapes input and handles inconclusive checks", () => {
  const html = render(
    {
      id: 2,
      title: "Ödeme <script>bad()</script>",
      payload: JSON.stringify([
        {
          op: { Method: "GET", Path: "/a&b" },
          reason: "<iframe>",
          state: "Skipped",
        },
      ]),
    },
    [],
  );
  assert.match(html, /Ödeme &lt;script&gt;/);
  assert.match(html, /\/a&amp;b/);
  assert.match(html, /&lt;iframe&gt;/);
  assert.match(html, /—/);
  assert.doesNotMatch(html, /<script|<iframe|NaN|undefined/);
});
