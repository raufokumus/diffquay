"use client";
import CIExplorer from "./ci-explorer";
import PolicyStudio from "./policy-studio";
import Suites from "./suites";
import Explorer from "./explorer";
import Replay from "./replay";
import { useEffect, useState } from "react";
import {
  Layers,
  Sun,
  Moon,
  Search,
  Pause,
  Play,
  Activity,
  Braces,
  Database,
  Terminal,
} from "lucide-react";
const demo = {
  sessions: [{ id: 42, target: "http://localhost:3000" }],
  rows: Array.from({ length: 48 }, (_, i) => ({
    id: 148 - i,
    recorded: "2027-01-01 14:25:" + String(59 - i).padStart(2, "0"),
    status: i % 11 === 3 ? 404 : 200,
    uri: [
      "/api/orders/1024",
      "/api/products",
      "/api/users/42",
      "/api/invoices/28",
      "/api/inventory",
      "/api/cart",
    ][i % 6],
    ms: Math.round(
      22 +
        Math.abs(Math.sin(i * 2.1) * 28) +
        Math.cos(i) * 15 +
        (i % 11 === 3 ? 62 : 0),
    ),
    shape:
      i % 11 === 3
        ? { error: "", code: 0 }
        : {
            id: 0,
            created_at: "",
            items: [{ sku: "", quantity: 0 }],
            active: false,
          },
  })),
};
function types(v) {
  return typeof v === "object" && v !== null
    ? Array.isArray(v)
      ? v.map(types)
      : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, types(x)]))
    : v === null
      ? null
      : typeof v;
}
export default function Page() {
  const [view, tab] = useState("traffic");
  const contracts = view === "contracts",
    suites = view === "suites";
  const [data, set] = useState(null),
    [error, fail] = useState(""),
    [sample, preview] = useState(false),
    [light, theme] = useState(false),
    [paused, pause] = useState(false),
    [session, choose] = useState(0),
    [id, pick] = useState(0),
    [q, search] = useState(""),
    [status, filter] = useState("all");
  useEffect(() => {
    if (sample || view !== "traffic") return;
    let active = true,
      timer;
    async function load() {
      try {
        const res = await fetch(
          "/api/history?id=" + session + "&request=" + id,
          { cache: "no-store" },
        );
        if (!res.ok) throw Error();
        const d = await res.json();
        if (active) {
          set(d);
          fail("");
        }
      } catch {
        if (active)
          fail("History unavailable. Check the database and local server.");
      }
      if (active && !paused) timer = setTimeout(load, 2000);
    }
    load();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [sample, session, id, paused, view]);
  const { sessions, rows } = (sample ? demo : data) || {
    sessions: [],
    rows: [],
  };
  const current = sessions.find((x) => x.id === session) || sessions[0];
  const visible = rows.filter(
    (r) =>
      r.uri.toLowerCase().includes(q.toLowerCase()) &&
      (status === "all" || Math.floor(r.status / 100) === Number(status)),
  );
  const selected = rows.find((r) => r.id === id) || rows[0];
  const max = Math.max(1, ...rows.map((r) => r.ms));
  function reset(n) {
    choose(n);
    pick(0);
    search("");
    filter("all");
    pause(false);
    set(null);
  }
  return (
    <main className={light ? "light" : ""}>
      <header>
        <strong>
          <Layers />
          DiffQuay
        </strong>
        <nav>
          <button
            aria-pressed={view === "traffic"}
            onClick={() => tab("traffic")}
          >
            Traffic
          </button>
          <button aria-pressed={contracts} onClick={() => tab("contracts")}>
            Contracts
          </button>
          <button aria-pressed={suites} onClick={() => tab("suites")}>
            Suites
          </button>
          <button
            aria-pressed={view === "policy"}
            onClick={() => tab("policy")}
          >
            Policies
          </button>
          <button aria-pressed={view === "ci"} onClick={() => tab("ci")}>
            CI reports
          </button>
        </nav>
        <div className="grow" />
        <button
          hidden={view !== "traffic"}
          onClick={() => {
            reset(0);
            preview(!sample);
          }}
        >
          {sample ? "Exit demo" : "Try demo"}
        </button>
        <button aria-label="Switch theme" onClick={() => theme(!light)}>
          {light ? <Moon /> : <Sun />}
        </button>
      </header>
      <div hidden={!contracts}>
        <Explorer />
      </div>
      {suites && <Suites />}
      <div hidden={view !== "policy"}>
        <PolicyStudio />
      </div>
      <div hidden={view !== "ci"}>
        <CIExplorer visible={view === "ci"} />
      </div>
      <article hidden={view !== "traffic"}>
        <section>
          <h1>Traffic inspector</h1>
          <div className="grow" />
          {sample ? (
            <b>Sample data</b>
          ) : (
            <button onClick={() => pause(!paused)}>
              {paused ? <Play /> : <Pause />}
              {paused ? "Resume" : "Pause updates"}
            </button>
          )}
        </section>
        {!sample && error && <p role="alert">{error}</p>}
        {!sample && !data ? (
          <p>{error ? "No data loaded" : "Reading history…"}</p>
        ) : (
          <>
            <section className="source">
              <Database />
              <select
                aria-label="Session"
                value={session}
                onChange={(e) => reset(+e.target.value)}
              >
                <option value={0}>
                  Latest {current && !session ? " · #" + current.id : ""}
                </option>
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    Session #{s.id} · {s.started} UTC
                  </option>
                ))}
              </select>
              <code>{current?.target || "No sessions"}</code>
              <div className="grow" />
              <small>
                {sample
                  ? "DEMO"
                  : error
                    ? "OFFLINE"
                    : paused
                      ? "PAUSED"
                      : "AUTO · 2s"}
              </small>
            </section>
            <Replay
              key={String(sample)}
              selected={selected}
              visible={visible}
              sample={sample}
            />
            {!rows.length ? (
              <div className="empty">
                <Terminal />
                <h2>
                  {current ? "Waiting for requests" : "Start a recording"}
                </h2>
                <p>
                  {current
                    ? "Send a GET request through your recorder."
                    : "Run this command from the DiffQuay folder, then send traffic through port 8787."}
                </p>
                <code>
                  {current
                    ? "curl http://127.0.0.1:8787/api/users/42"
                    : "diffquay record --target http://localhost:3000"}
                </code>
                <p>
                  <button
                    onClick={() => {
                      reset(0);
                      preview(true);
                    }}
                  >
                    Explore sample traffic
                  </button>
                </p>
              </div>
            ) : (
              <>
                <div className="chart">
                  <section>
                    <Activity />
                    <strong>Response time</strong>
                    <span>Last {rows.length} requests</span>
                    <div className="grow" />
                    <b>
                      {Math.round(
                        rows.reduce((s, r) => s + r.ms, 0) / rows.length,
                      )}{" "}
                      ms avg
                    </b>
                    <span>
                      {max === 1 && rows.every((r) => !r.ms) ? 0 : max} ms peak
                    </span>
                  </section>
                  <div className="bars">
                    {[...rows].reverse().map((r) => (
                      <button
                        key={r.id}
                        title={r.uri + " · " + r.ms + " ms"}
                        aria-label={"Inspect request " + r.id}
                        onClick={() => {
                          pick(r.id);
                          filter("all");
                          search("");
                        }}
                        style={{
                          height: Math.max(4, (r.ms / max) * 100) + "%",
                        }}
                        className={r.status >= 400 ? "bad" : ""}
                      />
                    ))}
                  </div>
                </div>
                <div className="split">
                  <div className="list">
                    <section className="search">
                      <Search />
                      <input
                        placeholder="Filter paths"
                        aria-label="Filter paths"
                        value={q}
                        onChange={(e) => search(e.target.value)}
                      />
                      <select
                        value={status}
                        aria-label="HTTP status"
                        onChange={(e) => filter(e.target.value)}
                      >
                        <option value="all">All statuses</option>
                        {[2, 3, 4, 5].map((n) => (
                          <option key={n} value={n}>
                            {n}xx
                          </option>
                        ))}
                      </select>
                    </section>
                    <div className="row labels">
                      <span>UTC</span>
                      <span>PATH · {visible.length}</span>
                      <span>STATUS</span>
                      <span>TIME</span>
                    </div>
                    <div className="scroll">
                      {visible.map((r) => (
                        <button
                          className={
                            "row " + (r.id === selected.id ? "chosen" : "")
                          }
                          key={r.id}
                          onClick={() => pick(r.id)}
                        >
                          <span>{r.recorded.slice(-8)}</span>
                          <code title={r.uri}>
                            <b>{r.method || "GET"} </b>
                            {r.uri}
                          </code>
                          <b className={r.status >= 400 ? "warn" : ""}>
                            {r.status}
                          </b>
                          <span>{r.ms} ms</span>
                        </button>
                      ))}
                      {!visible.length && <p>No matching requests</p>}
                    </div>
                  </div>
                  <aside>
                    <section>
                      <Braces />
                      <strong>Response schema</strong>
                    </section>
                    <code>
                      #{selected.id} · {selected.uri}
                    </code>
                    <pre>
                      {selected.shape === undefined
                        ? "No body"
                        : JSON.stringify(types(selected.shape), null, 2)}
                    </pre>
                    {selected.request !== undefined && (
                      <>
                        <span>Request · values cleared</span>
                        <pre>
                          {JSON.stringify(types(selected.request), null, 2)}
                        </pre>
                      </>
                    )}
                    <span>Recorded types only · Values hidden</span>
                  </aside>
                </div>
              </>
            )}
          </>
        )}
      </article>
    </main>
  );
}
