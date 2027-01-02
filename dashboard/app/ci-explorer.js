import { useState, useEffect, useRef } from "react";
import { Upload, Trash2, FileChartColumn } from "lucide-react";
import { Connection, PRs, Commit } from "./ci-connection";
import { groupKey, recommendedBase } from "./ci-git.mjs";
import Charts from "./suite-charts";
import { reports } from "./ci-library";
import { compareRows, parseReport, verdict } from "./ci-report.mjs";
import { outcome, difference } from "./suite-metrics.mjs";
import { profileNameOK } from "./rules.mjs";
import "./ci.css";

const date = (t) => new Date(t).toISOString().slice(0, 19).replace("T", " ");
const sort = (a, b) => b.time - a.time || b.id - a.id;
export default function CIExplorer({ visible }) {
  const [all, set] = useState(null),
    [refFilter, filterRef] = useState(""),
    [active, pick] = useState(null),
    [draft, edit] = useState(null),
    [busy, lock] = useState(false),
    [error, fail] = useState("");
  const file = useRef(null);
  useEffect(() => {
    if (!visible) return;
    let live = true;
    reports()
      .then((rows) => {
        if (live) set(rows.sort(sort));
      })
      .catch(() => {
        if (live) fail("Enable browser storage and reopen CI reports.");
      });
    return () => {
      live = false;
    };
  }, [visible]);
  async function perform(fn) {
    lock(true);
    fail("");
    try {
      await fn();
    } catch (e) {
      fail(e.message || "Cannot open report.");
    } finally {
      lock(false);
    }
  }
  function read(e) {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    perform(async () => {
      if (f.size > 4194304)
        throw Error("Select a ZIP up to 4 MiB or summary.json up to 1 MiB.");
      const data = parseReport(new Uint8Array(await f.arrayBuffer()));
      edit({
        ...data,
        time: data.time ?? f.lastModified,
        legacy: data.time === null,
      });
    });
  }
  function save(e) {
    e.preventDefault();
    perform(async () => {
      const { legacy, ...run } = draft;
      const rows = await reports("add", { ...run, suite: run.suite.trim() });
      set(rows.sort(sort));
      pick(rows.find((r) => !r.git && r.suite === run.suite.trim()).id);
      edit(null);
    });
  }
  const selected = all?.find((r) => r.id === active) ?? all?.[0];
  const groups = [...new Set(all?.filter((r) => !r.git).map((r) => r.suite))];
  const sources = [...new Map(all?.map((r) => [groupKey(r), r])).values()];
  const runs = all?.filter((r) => groupKey(r) === groupKey(selected));
  const matches = runs?.filter(
    (r) =>
      !r.git ||
      !refFilter ||
      [r.git.branch, r.git.sha, r.git.pr ? "#" + r.git.pr : ""].some((s) =>
        s.toLowerCase().includes(refFilter.toLowerCase()),
      ),
  );
  function remove() {
    if (!confirm("Remove this run from this browser?")) return;
    perform(async () => {
      const rows = await reports("delete", selected.id);
      set(rows.sort(sort));
      pick(runs.find((r) => r.id !== selected.id)?.id);
    });
  }
  return (
    <article className="suites ci">
      <section>
        <h1 className="grow">CI Report Explorer</h1>
        <input
          hidden
          aria-label="CI report file"
          type="file"
          ref={file}
          accept=".json,.zip"
          onChange={read}
        />
        <button
          className="primary"
          disabled={busy || !!draft || !all}
          onClick={() => file.current.click()}
        >
          <Upload />
          {busy ? "Working…" : "Import report"}
        </button>
      </section>
      <p>
        Open a DiffQuay Actions ZIP or summary.json. Reports stay in this
        browser on this device.
      </p>
      <Connection
        updated={(rows, focus) => {
          set(rows.sort(sort));
          if (focus) {
            filterRef("");
            pick(rows.find((r) => groupKey(r) === groupKey(focus)).id);
          }
        }}
      />
      {error && <p role="alert">{error}</p>}
      {draft ? (
        <form className="suiteBox" onSubmit={save}>
          <h2>Review import</h2>
          <p>
            {draft.results.length} GET requests · {draft.policy}
            {draft.github && " · GitHub #" + draft.github}
          </p>
          <section className="suiteFields">
            <label>
              Suite group
              <input
                required
                maxLength={64}
                list="ci-groups"
                placeholder="Store API"
                value={draft.suite}
                onChange={(e) => edit({ ...draft, suite: e.target.value })}
              />
            </label>
            <datalist id="ci-groups">
              {groups.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </datalist>
            <label>
              Completed (UTC)
              <input
                type="datetime-local"
                step="1"
                required
                value={
                  draft.time == null ? "" : date(draft.time).replace(" ", "T")
                }
                onChange={(e) =>
                  edit({
                    ...draft,
                    time: e.target.value
                      ? Date.parse(e.target.value + "Z")
                      : null,
                  })
                }
              />
            </label>
          </section>
          <p>
            {draft.legacy
              ? "No timestamp in this report. Check the file modification time shown above. "
              : ""}
            Use the same group to compare runs of one suite.
          </p>
          <section>
            <button
              className="primary"
              disabled={
                busy ||
                !profileNameOK(draft.suite) ||
                !Number.isFinite(draft.time)
              }
            >
              Save report
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                edit(null);
                fail("");
              }}
            >
              Cancel
            </button>
          </section>
        </form>
      ) : !all ? (
        !error && <p role="status">Loading reports…</p>
      ) : !selected ? (
        <div className="suiteBox ciEmpty">
          <FileChartColumn />
          <h2>No CI reports yet</h2>
          <p>
            Download the diffquay-suite artifact from a GitHub Actions run.
            Import two runs of the same suite to compare endpoint results.
          </p>
        </div>
      ) : (
        <div className="suiteBox">
          <section className="suiteFields">
            <label>
              Suite group
              <select
                value={groupKey(selected)}
                onChange={(e) => {
                  filterRef("");
                  pick(all.find((r) => groupKey(r) === e.target.value).id);
                }}
              >
                {sources.map((g) => (
                  <option key={groupKey(g)} value={groupKey(g)}>
                    {g.git ? g.git.repo + " · " : ""}
                    {g.suite}
                  </option>
                ))}
              </select>
            </label>
            {selected.git && (
              <label>
                Branch, commit or PR
                <input
                  type="search"
                  placeholder="main, SHA or #42"
                  value={refFilter}
                  onChange={(e) => filterRef(e.target.value)}
                />
              </label>
            )}
            <label>
              Current run
              <select
                value={selected.id}
                onChange={(e) => pick(+e.target.value)}
              >
                {!matches.includes(selected) && option(selected)}
                {matches.map(option)}
              </select>
            </label>
            <button
              disabled={busy}
              aria-label="Remove current report"
              onClick={remove}
            >
              <Trash2 />
            </button>
          </section>
          {selected.git && refFilter && (
            <p>
              {matches.length} matching runs. Select a result from Current run.
            </p>
          )}
          <PRs
            runs={runs}
            pick={(id) => {
              filterRef("");
              pick(id);
            }}
          />
          <Comparison
            key={selected.id}
            runs={runs.slice(runs.findIndex((r) => r.id === selected.id))}
          />
        </div>
      )}
    </article>
  );
}
function option(r) {
  return (
    <option key={r.id} value={r.id}>
      #{r.id} · {r.git && r.git.branch + " · " + r.git.sha.slice(0, 8) + " · "}
      {date(r.time)} UTC
    </option>
  );
}
function Comparison({ runs }) {
  const [query, search] = useState(""),
    [filter, choose] = useState("All"),
    [base, compare] = useState(null);
  const baseline = base ?? recommendedBase(runs[0], runs.slice(1))?.id ?? 0;
  const match = (r) => r.uri.toLowerCase().includes(query.toLowerCase().trim());
  const scoped = runs.map((r) => ({ ...r, results: r.results.filter(match) }));
  const current = scoped[0],
    prior = scoped.find((r) => r.id === baseline);
  const pairs = compareRows(current.results, prior?.results);
  const rows = pairs.filter(
    ({ now, trend }) =>
      filter === "All" ||
      filter === trend ||
      (now &&
        (filter === verdict(now) ||
          (filter === "Failed" && outcome(now) !== "Passed"))),
  );
  return (
    <>
      <section className="suiteFields">
        <label>
          Compare with
          <select
            disabled={runs.length < 2}
            value={baseline}
            onChange={(e) => {
              compare(+e.target.value);
              choose("All");
            }}
          >
            <option value="0">No baseline</option>
            {runs.slice(1).map(option)}
          </select>
        </label>
        <label>
          Endpoint
          <input
            type="search"
            placeholder="Filter GET paths"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
      </section>
      <p>
        Current · <b>{current.policy}</b>
        {current.github && " · GitHub #" + current.github}
        {prior &&
          " · Baseline · " +
            prior.policy +
            (prior.github ? " · GitHub #" + prior.github : "")}
      </p>
      <Commit run={current} />
      {prior && <Commit run={prior} />}
      {current.git?.pr && prior && prior.git?.sha !== current.git.baseSha && (
        <p className="warn">
          The selected baseline differs from the PR base commit.
        </p>
      )}
      {prior && prior.policy !== current.policy && (
        <p className="warn">
          Policy versions differ. Review the rule limits before interpreting
          regressions.
        </p>
      )}
      <Charts runs={scoped} index={0} prior={prior} imported />
      <section className="suiteBar">
        <h2 className="grow">
          Endpoints · {rows.length}/{pairs.length}
        </h2>
        <select
          aria-label="Filter outcomes"
          value={filter}
          onChange={(e) => choose(e.target.value)}
        >
          {[
            "All",
            "Failed",
            "Passed",
            "Allowed",
            "Slow",
            "Changed",
            "Error",
            ...(prior
              ? [
                  "Regression",
                  "Recovered",
                  "Added",
                  "Removed",
                  "Outcome changed",
                  "Same outcome",
                ]
              : []),
          ].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </section>
      <p>
        Charts follow the path filter. The outcome filter applies to this table.
        Repeated paths match in recording order.
      </p>
      <div className="ciRow ciHead">
        <span>GET path</span>
        <span>Current</span>
        <span>Baseline</span>
        <span>Change</span>
      </div>
      {rows.map(({ now, before, key, trend }) => (
        <div key={key} className="ciRow">
          <code>{(now ?? before).uri}</code>
          <Result row={now} title="Current" />
          <Result row={before} title="Baseline" />
          <div>
            <span
              className={
                trend === "Regression"
                  ? "warn"
                  : trend === "Recovered"
                    ? "suiteGood"
                    : ""
              }
            >
              {trend}
            </span>
            {now && before && <p>{difference(now, before, "ms")}</p>}
          </div>
        </div>
      ))}
      {!rows.length && <p>No endpoints match these filters.</p>}
    </>
  );
}
function Result({ row: r, title }) {
  return (
    <div>
      <span className="ciMobile">{title} · </span>
      {!r ? (
        "—"
      ) : (
        <>
          <span className={outcome(r) === "Passed" ? "suiteGood" : "warn"}>
            {verdict(r)}
          </span>
          {r.status && (
            <p>
              HTTP {r.status} · {r.ms} ms
            </p>
          )}
          <details>
            <summary>
              {r.changed ?? "—"} / {r.maxChanges} changes
            </summary>
            <p>
              {r.path || "Defaults"} · {r.strict ? "Strict" : "Default"} ·{" "}
              {r.excluded} excluded · Expected HTTP {r.expected}
            </p>
          </details>
        </>
      )}
    </div>
  );
}
