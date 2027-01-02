import { useRef, useState } from "react";
import { Upload, Download } from "lucide-react";
import { parseSuite, maxBytes } from "./suite-format.mjs";
import { localOrigin } from "./guard.mjs";

export default function SuiteFiles({ suite, request, reload, children }) {
  const file = useRef(null);
  const [bundle, set] = useState(null),
    [target, change] = useState(""),
    [busy, lock] = useState(false),
    [error, fail] = useState("");
  async function perform(task) {
    lock(true);
    fail("");
    try {
      await task();
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  function read(e) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    set(null);
    change("");
    perform(async () => {
      if (f.size > maxBytes) throw Error("Suite exceeds 1 MiB.");
      set(
        parseSuite(
          new TextDecoder("utf-8", { fatal: true }).decode(
            await f.arrayBuffer(),
          ),
        ),
      );
    });
  }
  function download() {
    perform(async () => {
      const { bundle } = await request("export", { id: suite.id });
      const a = document.createElement("a");
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(bundle)], { type: "application/json" }),
      );
      a.href = url;
      a.download = "diffquay-suite-" + suite.id + ".json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    });
  }
  function save() {
    perform(async () => {
      const { id } = await request("import", { target, bundle });
      set(null);
      reload(id);
    });
  }
  return (
    <>
      <section className="suiteTransfer">
        <input
          hidden
          ref={file}
          type="file"
          accept=".json,application/json"
          aria-label="Suite JSON file"
          onChange={read}
        />
        <button disabled={busy} onClick={() => file.current.click()}>
          <Upload />
          Import JSON
        </button>
        {suite && !bundle && (
          <button disabled={busy} onClick={download}>
            <Download />
            Export JSON {suite.pin ? "v2" : "v1"}
          </button>
        )}
        <span>Review paths, field names and rules before sharing.</span>
      </section>
      {error && <p role="alert">{error}</p>}
      {bundle && (
        <div className="suiteBox">
          <h2>Import preview · v{bundle.version}</h2>
          {bundle.policy && (
            <details>
              <summary>
                Included policy · {bundle.policy.name} v{bundle.policy.revision}
              </summary>
              <pre>{JSON.stringify(bundle.policy.doc, null, 2)}</pre>
            </details>
          )}
          <p>
            {bundle.requests.length} GET · Base ·{" "}
            {bundle.rules.strict ? "Strict" : "Default"} rules ·{" "}
            {bundle.rules.ignore.length
              ? "Excluded " + bundle.rules.ignore.join(", ")
              : "No exclusions"}
          </p>
          <div className="suiteList">
            {bundle.requests.map((r, i) => (
              <p key={i}>
                <b>GET</b> <code>{r.uri}</code> · HTTP {r.status}{" "}
                {bundle.policy &&
                  " · " + (bundle.policy.mapping[i] || "Policy defaults")}
              </p>
            ))}
          </div>
          <section className="suiteFields">
            <label>
              Imported suite name
              <input
                maxLength={64}
                value={bundle.name}
                onChange={(e) => set({ ...bundle, name: e.target.value })}
              />
            </label>
            <label>
              Import target
              <input
                placeholder="http://127.0.0.1:4000"
                value={target}
                onChange={(e) => change(e.target.value)}
              />
            </label>
            <button
              disabled={busy}
              onClick={() => {
                set(null);
                fail("");
              }}
            >
              Cancel
            </button>
            <button
              className="primary"
              disabled={busy || !bundle.name.trim() || !localOrigin(target)}
              onClick={save}
            >
              Import suite
            </button>
          </section>
          <p>
            Creates a new Traffic session with structural baselines and no
            original timings. No requests are sent. Scheduling and notifications
            start off.
          </p>
        </div>
      )}
      <div hidden={!!bundle}>{children}</div>
    </>
  );
}
