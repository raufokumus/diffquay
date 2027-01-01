import Rules from "./replay-rules";
import { defaults } from "./rules.mjs";
import BodyEditor, { confirmWrite } from "./body-editor";
import { preview } from "./privacy.mjs";
import { useState, useRef } from "react";
import { Play, History, X } from "lucide-react";

function describe(v) {
  if (v === undefined) return "No body";
  if (v === null) return "null";
  if (Array.isArray(v)) return v.map(describe);
  if (typeof v === "object")
    return Object.fromEntries(
      Object.keys(v)
        .sort()
        .map((k) => [k, describe(v[k])]),
    );
  return typeof v;
}
function Compare({ report: r }) {
  const applied = r.rules ?? defaults;
  const before = describe(r.before.shape),
    after = describe(r.after.shape);
  const lines = [];
  const excluded = new Set(applied.ignore);
  function align(
    a,
    b,
    indent = "",
    key = "",
    left = "",
    right = "",
    path = "",
    ignored = false,
  ) {
    ignored ||= excluded.has(path);
    const obj = (x) => x !== null && typeof x === "object";
    const fmt = (x) => (x === undefined ? null : JSON.stringify(x));
    if (obj(a) && obj(b) && Array.isArray(a) === Array.isArray(b)) {
      const arr = Array.isArray(a),
        open = arr ? "[" : "{",
        close = arr ? "]" : "}";
      lines.push([indent + key + open, indent + key + open]);
      const keys = Array.from(
        new Set([...Object.keys(a), ...Object.keys(b)]),
      ).sort(arr ? (x, y) => x - y : undefined);
      const last = (x) => keys.filter((k) => Object.hasOwn(x, k)).at(-1);
      const la = last(a),
        lb = last(b);
      for (const k of keys)
        align(
          Object.hasOwn(a, k) ? a[k] : undefined,
          Object.hasOwn(b, k) ? b[k] : undefined,
          indent + "  ",
          arr ? "" : JSON.stringify(k) + ": ",
          k === la ? "" : ",",
          k === lb ? "" : ",",
          path + "/" + k.replaceAll("~", "~0").replaceAll("/", "~1"),
          ignored,
        );
      lines.push([indent + close + left, indent + close + right]);
    } else
      lines.push([
        a === undefined ? "" : indent + key + fmt(a) + left,
        b === undefined ? "" : indent + key + fmt(b) + right,
        fmt(a) !== fmt(b) && !ignored,
      ]);
  }
  align(before, after);
  return (
    <div className="comparison">
      <section>
        <strong>
          {r.before.method || "GET"} {r.before.uri}
        </strong>
        <div className="grow" />
        <span>{r.target}</span>
      </section>
      <p className="ruleSummary">
        {applied.strict ? "Strict" : "Default"} comparison ·{" "}
        {applied.ignore.length
          ? "Excluded: " +
            applied.ignore.map((x) => JSON.stringify(x)).join(", ")
          : "No exclusions"}
      </p>
      <section className="changes">
        {r.changes?.length ? (
          r.changes.map((s, i) => (
            <code className="warn" key={i}>
              {s}
            </code>
          ))
        ) : (
          <b>No changes under these rules</b>
        )}
      </section>
      <div className="pair">
        {[r.before, r.after].map((x, i) => (
          <div key={i}>
            <strong>{i ? "Replay" : "Recorded"}</strong>
            <span>
              HTTP {x.status} · {x.ms} ms
            </span>
          </div>
        ))}
      </div>
      <div className="lines">
        {lines.map(([a, b, changed], i) => (
          <div key={i} className={"pair " + (changed ? "delta" : "")}>
            <code>{a}</code>
            <code>{b}</code>
          </div>
        ))}
      </div>
      <p>
        Types only. Excluded fields remain visible. Only the findings above
        count.
      </p>
    </div>
  );
}
export default function Replay({ selected, visible, sample }) {
  const [target, setTarget] = useState("http://localhost:4000"),
    [rules, setRules] = useState(defaults),
    [editing, setEditing] = useState(false),
    [list, setList] = useState([]),
    [report, show] = useState(null),
    [busy, setBusy] = useState(""),
    [error, fail] = useState(""),
    [scope, setScope] = useState("one");
  const dialog = useRef(),
    stop = useRef(false);
  async function history(id = 0) {
    setBusy("Loading reports…");
    fail("");
    try {
      const res = await fetch("/api/reports?id=" + id, { cache: "no-store" });
      if (!res.ok) throw Error();
      const data = await res.json();
      setList(data.list);
      show(data.report || null);
    } catch {
      fail("Cannot load reports.");
    } finally {
      setBusy("");
    }
  }
  const [draft, setDraft] = useState({});
  const raw = draft.id === selected?.id ? draft.raw || "" : "";
  const write =
    scope === "one" && selected?.method && selected.method !== "GET";
  const reads = visible.filter(
    (x) => (!x.method || x.method === "GET") && !x.redacted,
  );
  async function run() {
    if (write && !confirmWrite(selected.method, target, selected.uri, raw))
      return;
    if (write) setDraft({});
    const jobs = scope === "one" ? [selected] : [...reads].reverse();
    stop.current = false;
    fail("");
    if (sample) {
      const before = selected,
        after = {
          ...before,
          ms: 18,
          shape: { id: "", items: [{ sku: "", quantity: 0 }], active: false },
        };
      show({
        id: 1,
        before,
        after,
        target: "Demo · simulated",
        changes: Object.hasOwn(before.shape, "id")
          ? ["$/created_at removed", "$/id type changed (number -> string)"]
          : ["$/error removed", "$/code removed"],
      });
      dialog.current.showModal();
      return;
    }
    let last = 0,
      problem = "";
    for (const [i, r] of jobs.entries()) {
      if (stop.current) break;
      setBusy("Replaying " + (i + 1) + " / " + jobs.length);
      try {
        const res = await fetch("/api/reports", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: r.id,
            rules,
            target,
            method: r.method || "GET",
            confirm: !!write,
            body: write ? raw : undefined,
          }),
        });
        const d = await res.json();
        if (!res.ok) throw Error(d.error || "Replay unavailable");
        last = d.id;
      } catch (e) {
        problem = "Request #" + r.id + ": " + e.message;
        break;
      }
    }
    if (last) {
      await history(last);
      dialog.current.showModal();
    }
    if (problem) fail(problem);
    setBusy("");
  }
  return (
    <div className="replay">
      {write && !selected.redacted && (
        <BodyEditor
          raw={raw}
          disabled={!!busy}
          change={(v) => setDraft({ id: selected.id, raw: v })}
        />
      )}
      <section>
        {!sample && (
          <>
            <input
              aria-label="Replay target"
              disabled={!!busy}
              value={target}
              onChange={(e) => {
                setEditing(false);
                setRules(defaults);
                setTarget(e.target.value);
              }}
            />
            <select
              aria-label="Replay scope"
              disabled={!!busy}
              value={scope}
              onChange={(e) => setScope(e.target.value)}
            >
              <option value="one">Selected #{selected?.id || "—"}</option>
              <option value="all">Filtered GET ({reads.length})</option>
            </select>
            <Rules
              open={editing}
              toggle={setEditing}
              key={target}
              target={target}
              rules={rules}
              change={setRules}
              busy={!!busy}
            />
          </>
        )}
        <button
          className="primary"
          disabled={
            !!busy ||
            editing ||
            !selected ||
            (scope === "one" && selected.redacted) ||
            (write && !preview(raw)) ||
            (scope === "all" && !reads.length)
          }
          onClick={run}
        >
          <Play />
          {busy || (sample ? "Preview comparison" : "Run replay")}
        </button>
        {busy.startsWith("Replaying") && scope === "all" && (
          <button onClick={() => (stop.current = true)}>
            Stop after current
          </button>
        )}
        {!sample && (
          <button
            disabled={!!busy}
            onClick={() => {
              dialog.current.showModal();
              history();
            }}
          >
            <History />
            Reports
          </button>
        )}
      </section>
      {!sample && (
        <p>
          {selected?.redacted
            ? "Masked paths cannot be replayed."
            : "Bulk replay sends GET only."}{" "}
          Use a trusted test service.{" "}
          {scope === "one" &&
            selected &&
            (selected.method || "GET") + " " + selected.uri}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      <dialog ref={dialog} aria-label="Replay comparison">
        <section>
          <strong>{sample ? "Sample comparison" : "Replay reports"}</strong>
          <div className="grow" />
          <button
            aria-label="Close reports"
            onClick={() => dialog.current.close()}
          >
            <X />
          </button>
        </section>
        {list.length > 0 && (
          <select
            aria-label="Saved report"
            disabled={!!busy}
            value={report?.id}
            onChange={(e) => history(+e.target.value)}
          >
            {list.map((x) => (
              <option key={x.id} value={x.id}>
                #{x.id} · {x.created} UTC · Request #{x.request_id} ·{" "}
                {x.changed} {x.changed === 1 ? "change" : "changes"}
              </option>
            ))}
          </select>
        )}
        {busy ? (
          <p>{busy}</p>
        ) : report ? (
          <Compare report={report} />
        ) : (
          <p>{error || "No saved reports. Run a replay to create one."}</p>
        )}
      </dialog>
    </div>
  );
}
