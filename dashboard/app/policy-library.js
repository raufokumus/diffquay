import { useState, useEffect } from "react";
import { request } from "./suite-request";
import { initial } from "./policy.mjs";

export default function PolicyLibrary({ doc, replace, disabled, invalid }) {
  const [versions, set] = useState([]),
    [current, open] = useState(null),
    [name, rename] = useState(""),
    [error, fail] = useState(""),
    [busy, lock] = useState(false),
    [status, notice] = useState("");
  const history = versions.filter((v) => v.name === current?.name);
  const latest = history[0];
  const same = current && current.name === name.trim();
  const dirty = doc !== (current?.doc ?? initial);
  const names = [...new Set(versions.map((v) => v.name))];
  async function perform(fn) {
    lock(true);
    fail("");
    notice("");
    try {
      await fn();
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  function refresh() {
    return perform(async () => set((await request("policyList")).versions));
  }
  useEffect(() => {
    refresh();
  }, []);
  function load(id) {
    if (dirty && !confirm("Discard unsaved edits?")) return;
    perform(async () => {
      const next = id ? await request("policyRead", { version: id }) : null;
      open(
        next
          ? { ...next, head: versions.find((v) => v.name === next.name).id }
          : null,
      );
      rename(next?.name ?? "");
      replace(next?.doc ?? initial);
    });
  }
  function save() {
    perform(async () => {
      const saved = await request("policySave", {
        name,
        head: same ? current.head : null,
        doc,
      });
      set([saved, ...versions]);
      open({ ...saved, doc, head: saved.id });
      rename(saved.name);
      notice("Saved " + saved.name + " v" + saved.revision);
    });
  }
  return (
    <fieldset className="policyLibrary" disabled={busy || disabled}>
      <legend>SQLite library</legend>
      <section>
        <label>
          Policy
          <select
            value={current?.name ?? ""}
            onChange={(e) =>
              load(versions.find((v) => v.name === e.target.value)?.id)
            }
          >
            <option value="">New policy</option>
            {names.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        {current && (
          <label>
            Version history
            <select
              value={current.id}
              onChange={(e) => load(Number(e.target.value))}
            >
              {history.map((v) => (
                <option key={v.id} value={v.id}>
                  v{v.revision} · {v.created} UTC
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Policy name
          <input
            maxLength={64}
            placeholder="Orders API"
            value={name}
            onChange={(e) => rename(e.target.value)}
          />
        </label>
        <button
          disabled={
            invalid ||
            !name.trim() ||
            (!dirty && same && latest?.id === current.id)
          }
          onClick={save}
        >
          {same ? "Save new version" : current ? "Save copy" : "Save policy"}
        </button>
        <button onClick={refresh}>Refresh library</button>
      </section>
      {busy ? (
        <p role="status">Updating library…</p>
      ) : error ? (
        <p role="alert">{error}</p>
      ) : (
        <p role="status">
          {dirty
            ? "Unsaved changes"
            : current && current.id !== latest?.id
              ? "Historical version. Save as a new revision to restore it."
              : status ||
                "Saving creates a version. Change the name to save a copy."}
        </p>
      )}
    </fieldset>
  );
}
