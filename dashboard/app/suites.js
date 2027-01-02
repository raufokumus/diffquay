import SuiteFiles from "./suite-files";
import Automation from "./suite-automation";
import Charts from "./suite-charts";
import { slow, outcome, validLimit } from "./suite-metrics.mjs";
import { useState, useEffect, useRef } from "react";
import { Plus, Play, Trash2, RefreshCw } from "lucide-react";
import Rules from "./replay-rules";
import { defaults } from "./rules.mjs";
import "./suites.css";

import { request } from "./suite-request";
import SuitePolicy from "./suite-policy";
export default function Suites() {
  const [data, set] = useState(null),
    [error, fail] = useState(""),
    [selected, select] = useState(null),
    [version, refresh] = useState(0);
  useEffect(() => {
    let active = true;
    request("list")
      .then((d) => {
        if (active) {
          set(d);
          fail("");
        }
      })
      .catch((e) => {
        if (active) fail(e.message);
      });
    return () => {
      active = false;
    };
  }, [version]);
  function reload(id) {
    select(id);
    set(null);
    refresh((v) => v + 1);
  }
  const suite =
    data?.list.find((s) => s.id === selected) ||
    (selected === 0 ? null : data?.list[0]);
  return (
    <article className="suites">
      <section>
        <h1>Regression suites</h1>
        <div className="grow" />
        <button
          aria-label="Refresh recordings"
          onClick={() => reload(selected)}
        >
          <RefreshCw />
        </button>
        {suite && (
          <button onClick={() => select(0)}>
            <Plus />
            New suite
          </button>
        )}
      </section>
      <p>
        Replay saved GET requests against one local API and track changes across
        runs.
      </p>
      {error ? (
        <p role="alert">{error}</p>
      ) : !data ? (
        <p role="status">Loading recordings…</p>
      ) : (
        <>
          <SuiteFiles suite={suite} request={request} reload={reload}>
            {data.list.length > 0 && (
              <section className="source">
                <label htmlFor="suite">Suite</label>
                <select
                  id="suite"
                  value={suite?.id || 0}
                  onChange={(e) => select(+e.target.value)}
                >
                  <option value="0">New suite</option>
                  {data.list.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} · {s.members.length} GET
                    </option>
                  ))}
                </select>
              </section>
            )}
            {suite ? (
              <Suite key={suite.id} suite={suite} reload={reload} />
            ) : (
              <Builder records={data.records} reload={reload} />
            )}
          </SuiteFiles>
        </>
      )}
    </article>
  );
}

function Builder({ records, reload }) {
  const [name, setName] = useState(""),
    [target, setTarget] = useState("http://127.0.0.1:4000"),
    [ids, setIds] = useState([]),
    [q, search] = useState(""),
    [rules, change] = useState(defaults),
    [open, toggle] = useState(false),
    [busy, lock] = useState(false),
    [error, fail] = useState("");
  const shown = records.filter((r) =>
    r.uri.toLowerCase().includes(q.toLowerCase()),
  );
  async function save() {
    lock(true);
    try {
      const d = await request("create", { name, target, ids, rules });
      reload(d.id);
    } catch (e) {
      fail(e.message);
      lock(false);
    }
  }
  if (!records.length)
    return (
      <div className="suiteBox">
        <h2>No eligible recordings</h2>
        <p>
          Record unmasked GET requests in Traffic, then refresh this page. Demo
          previews are excluded.
        </p>
        <code>diffquay record --help</code>
      </div>
    );
  return (
    <div className="suiteBox">
      <section>
        <h2>New suite</h2>
        <div className="grow" />
        <button
          className="primary"
          disabled={!name.trim() || !ids.length || busy || open}
          onClick={save}
        >
          Save suite
        </button>
      </section>
      <section className="suiteFields">
        <label>
          Suite name
          <input
            maxLength={64}
            placeholder="Orders API"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label>
          Replay target
          <input
            value={target}
            onChange={(e) => {
              setTarget(e.target.value);
              change(defaults);
              toggle(false);
            }}
          />
        </label>
        <Rules
          key={target}
          target={target}
          rules={rules}
          change={change}
          busy={busy}
          open={open}
          toggle={toggle}
        />
      </section>
      <p>
        Saving fixes the target, rules and selection for future runs. No
        requests are sent.
      </p>
      {error && <p role="alert">{error}</p>}
      <section className="suiteBar">
        <input
          type="search"
          aria-label="Filter recordings"
          placeholder="Filter by path"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        <div className="grow" />
        <b>{ids.length} / 20 selected</b>
      </section>
      <p>Latest 300 eligible GET recordings</p>
      <div className="suiteList">
        {shown.map((r) => (
          <label key={r.id} className="suitePick">
            <input
              type="checkbox"
              checked={ids.includes(r.id)}
              disabled={busy || (ids.length >= 20 && !ids.includes(r.id))}
              onChange={(e) =>
                setIds(
                  e.target.checked
                    ? [...ids, r.id]
                    : ids.filter((i) => i !== r.id),
                )
              }
            />
            <b>GET</b>
            <code>{r.uri}</code>
            <span>
              #{r.id} · Session {r.session_id} · {r.recorded}
            </span>
          </label>
        ))}
        {!shown.length && <p>No matching recordings.</p>}
      </div>
    </div>
  );
}

function Suite({ suite: s, reload }) {
  const latest = useRef(null);
  const [settings, configure] = useState(null);
  const [threshold, setThreshold] = useState(null);
  const [runs, set] = useState(null),
    [busy, lock] = useState(false),
    [error, fail] = useState(""),
    [index, pick] = useState(0),
    [base, compare] = useState(1),
    [version, refresh] = useState(0);
  useEffect(() => {
    let active = true,
      timer;
    async function load() {
      try {
        const d = await request("history", { id: s.id });
        if (!active) return;
        configure(d);
        if (latest.current && latest.current !== d.runs[0]?.id) {
          pick(0);
          compare(1);
        }
        latest.current = d.runs[0]?.id;
        set(d.runs);
        lock(d.running);
        timer = setTimeout(load, d.running ? 2000 : 15000);
      } catch (e) {
        if (active) {
          fail(e.message);
          lock(false);
        }
      }
    }
    load();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [version, s.id]);
  async function saveAutomation(config) {
    const updated = await request("configure", {
      id: s.id,
      target: s.target,
      ...config,
    });
    configure(updated.automation);
    refresh((v) => v + 1);
  }
  const limitText = threshold ?? String(runs?.[0]?.results[0]?.limit ?? "");
  const limit = limitText === "" ? null : Number(limitText);
  async function act(action) {
    if (
      action === "delete" &&
      !window.confirm(
        "Delete this suite and its run history? Individual replay reports will remain.",
      )
    )
      return;
    lock(true);
    fail("");
    try {
      await request(action, { id: s.id, target: s.target, limit });
      if (action === "delete") return reload(null);
      setThreshold(null);
      pick(0);
      compare(1);
      refresh((v) => v + 1);
    } catch (e) {
      fail(e.message);
      lock(false);
    }
  }
  const run = runs?.[index],
    prior = runs?.[base];
  const count = (state) =>
    run.results.filter((r) => outcome(r) === state).length;
  const options = runs?.map((r, i) => (
    <option key={r.id} value={i}>
      #{r.id} · {r.created} UTC
    </option>
  ));
  return (
    <div className="suiteBox">
      <section>
        <h2>{s.name}</h2>
        <div className="grow" />
        <button
          disabled={busy || !runs}
          aria-label="Delete suite"
          onClick={() => act("delete")}
        >
          <Trash2 />
        </button>
        <label className="limitField">
          Next run limit (ms){" "}
          <input
            type="number"
            min="1"
            max="60000"
            step="1"
            placeholder="Off"
            disabled={busy || !runs}
            value={limitText}
            onChange={(e) => setThreshold(e.target.value)}
          />
        </label>
        <button
          className="primary"
          disabled={busy || !runs || !validLimit(limit)}
          onClick={() => act("run")}
        >
          <Play />
          {busy ? "Running…" : "Run suite"}
        </button>
      </section>
      <p>
        <code>{s.target}</code> · {s.members.length} GET ·{" "}
        {s.pin ? "Base · " : ""}
        {s.rules.strict ? "Strict" : "Default"} rules{" "}
        {s.rules.ignore.length > 0 && "· Excluded " + s.rules.ignore.join(", ")}
      </p>
      {error && <p role="alert">{error}</p>}
      <SuitePolicy suite={s} reload={reload} busy={busy} />
      {settings && (
        <Automation
          suite={s}
          settings={settings}
          busy={busy}
          save={saveAutomation}
        />
      )}
      {!validLimit(limit) && (
        <p role="alert">Use 1–60000 whole milliseconds or leave blank.</p>
      )}
      {busy && <p role="status">Replaying sequentially against {s.target}…</p>}
      {!runs && !error && <p>Loading history…</p>}
      {run ? (
        <>
          <section className="suiteFields">
            <label>
              Run
              <select
                disabled={busy}
                value={index}
                onChange={(e) => {
                  pick(+e.target.value);
                  compare(+e.target.value + 1);
                }}
              >
                {options}
              </select>
            </label>
            <label>
              Compare with
              <select
                disabled={busy || index === runs.length - 1}
                value={prior ? base : ""}
                onChange={(e) => compare(+e.target.value)}
              >
                <option disabled value="">
                  No earlier run
                </option>
                {options.slice(index + 1)}
              </select>
            </label>
          </section>
          <p>
            Source · {run.source} · Webhook{" "}
            <span className={run.delivery === "failed" ? "warn" : ""}>
              {run.delivery}
            </span>
          </p>
          <Charts runs={runs} index={index} prior={prior} />
          <section className="suiteBar">
            <b>{count("Passed")} passed</b>
            <span className="warn">{count("Slow")} slow</span>
            <span className="warn">{count("Changed")} changed</span>
            <span>
              {count("Error")} {count("Error") === 1 ? "error" : "errors"}
            </span>
          </section>
        </>
      ) : (
        runs &&
        !busy && <p>No runs yet. Review the paths below before starting.</p>
      )}
      <div className="suiteGrid suiteHead">
        <span>Recorded request</span>
        <span>Result</span>
        <span>Baseline run</span>
        <span>Trend</span>
      </div>
      {s.members.map((m) => {
        const result = run?.results.find((r) => r.id === m.id),
          old = prior?.results.find((r) => r.id === m.id);
        const trend = !old
          ? "—"
          : outcome(old) === outcome(result)
            ? slow(old) !== slow(result)
              ? slow(result)
                ? "Now over limit"
                : "Within limit"
              : old.changed === result.changed
                ? "Same status"
                : "Count changed"
            : result.state === "Error"
              ? "Replay error"
              : old.state === "Error"
                ? "Replay restored"
                : outcome(result) === "Passed"
                  ? "Recovered"
                  : outcome(old) === "Passed"
                    ? outcome(result) === "Slow"
                      ? "Now over limit"
                      : "Regression"
                    : "Failure changed";
        return (
          <div key={m.id} className="suiteGrid">
            <div>
              <code>{m.uri}</code>
              <p>
                GET · #{m.id} · HTTP {m.status}
              </p>
            </div>
            <Result key={"current-" + result?.report} row={result} />
            <Result key={"prior-" + old?.report} row={old} />
            <span
              className={
                trend === "Recovered"
                  ? "suiteGood"
                  : trend === "Regression"
                    ? "warn"
                    : ""
              }
            >
              {trend}
            </span>
          </div>
        );
      })}
      {run && (
        <p>
          Results compare each response to its recording. Trends compare
          outcomes across the latest 30 runs. Errors indicate an unavailable
          recording, target or replay engine.
        </p>
      )}
    </div>
  );
}
function Result({ row }) {
  const [changes, set] = useState(null);
  async function show(e) {
    if (!e.currentTarget.open || changes) return;
    try {
      const res = await fetch("/api/reports?id=" + row.report, {
        cache: "no-store",
      });
      const { report } = await res.json();
      if (report?.id !== row.report || !Array.isArray(report.changes))
        throw Error();
      set(report.changes);
    } catch {
      set(["Report unavailable."]);
    }
  }
  if (!row) return <span>—</span>;
  return (
    <div>
      <span className={outcome(row) === "Passed" ? "suiteGood" : "warn"}>
        {outcome(row)}
        {row.changed > 0 &&
          " · " +
            row.changed +
            (row.state === "Passed" ? " allowed" : " findings")}
      </span>
      {row.policy && (
        <details>
          <summary>
            {row.policy.name} v{row.policy.revision}
          </summary>
          <p>
            {row.policy.path || "Defaults"} ·{" "}
            {row.policy.strict ? "Strict" : "Default"} · Max{" "}
            {row.policy.maxChanges}
          </p>
          <p>Ignored: {row.policy.ignore.join(", ") || "None"}</p>
        </details>
      )}
      {row.status && (
        <p>
          {row.status} · {row.ms} ms
        </p>
      )}
      {slow(row) && <p className="warn">Over {row.limit} ms</p>}
      {row.changed > 0 && (
        <details onToggle={show}>
          <summary>Findings</summary>
          {changes ? (
            changes.map((change, i) => <p key={i}>{change}</p>)
          ) : (
            <p>Loading…</p>
          )}
        </details>
      )}
    </div>
  );
}
