import { useState, useEffect, useRef } from "react";
import { reports } from "./ci-library";
import { pullRequests } from "./ci-git.mjs";
import { RefreshCw } from "lucide-react";

const key = "diffquay.github.v1";
export function Connection({ updated }) {
  const [repo, setRepo] = useState(""),
    [name, setName] = useState("diffquay-suite"),
    [saved, save] = useState(null),
    [message, status] = useState(""),
    [error, fail] = useState(""),
    [busy, lock] = useState(false);
  const active = useRef(null);
  const notify = useRef(updated);
  notify.current = updated;
  async function sync(config, manual = false) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    lock(true);
    fail("");
    try {
      const stored = await reports();
      const known = [
        ...new Set([
          ...stored
            .filter((r) => r.git?.repo === config.repo)
            .map((r) => r.git.artifact),
          ...config.known,
        ]),
      ].slice(0, 200);
      const res = await fetch("/api/github", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repo: config.repo, name: config.name, known }),
        signal: controller.signal,
      });
      const data = await res.json();
      if (!res.ok) throw Error(data.error || "GitHub unavailable.");
      if (controller.signal.aborted) return;
      const rows = await reports("sync", data.rows);
      if (controller.signal.aborted) return;
      const next = {
        ...config,
        known: [
          ...data.rows.map((r) => r.git.artifact),
          ...(data.invalid ?? []),
          ...known,
        ].slice(0, 100),
      };
      localStorage.setItem(key, JSON.stringify(next));
      save(next);
      if (data.rows.length) notify.current(rows, manual ? data.rows[0] : null);
      status(
        data.needsToken
          ? data.available +
              " artifacts found. Set DIFFQUAY_GITHUB_TOKEN on the dashboard server with Actions read access to download artifacts."
          : new Date().toLocaleTimeString() +
              " · " +
              data.rows.length +
              " imported · " +
              data.skipped.length +
              " skipped · " +
              (data.available - data.rows.length - data.skipped.length) +
              " pending",
      );
    } catch (e) {
      if (!controller.signal.aborted) fail(e.message);
    } finally {
      if (active.current === controller) {
        active.current = null;
        lock(false);
      }
    }
  }
  useEffect(() => {
    try {
      const config = JSON.parse(localStorage.getItem(key));
      if (config) {
        save(config);
        setRepo(config.repo);
        setName(config.name);
        sync(config);
      }
    } catch {
      fail("Cannot open saved GitHub connection.");
    }
    return () => {
      active.current?.abort();
      active.current = null;
    };
  }, []);
  useEffect(() => {
    if (!saved) return;
    const timer = setInterval(() => sync(saved), 300000);
    return () => clearInterval(timer);
  }, [saved]);
  return (
    <details className="ciConnection">
      <summary>
        GitHub · {saved ? saved.repo : "Connect repository"}
        {busy
          ? " · Syncing…"
          : message.includes("DIFFQUAY_GITHUB_TOKEN")
            ? " · Token required"
            : ""}
        {error ? " · Check connection" : ""}
      </summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sync(
            saved ?? {
              repo: repo.trim().toLowerCase(),
              name: name.trim(),
              known: [],
            },
            true,
          );
        }}
      >
        <section className="suiteFields">
          <label>
            Repository
            <input
              placeholder="owner/repository"
              required
              disabled={!!saved || busy}
              value={repo}
              onChange={(e) => setRepo(e.target.value)}
            />
          </label>
          <label>
            Artifact name
            <input
              required
              disabled={!!saved || busy}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <button className="primary" disabled={busy}>
            <RefreshCw />
            {saved ? "Sync now" : "Connect"}
          </button>
          {saved && (
            <button
              type="button"
              onClick={() => {
                active.current?.abort();
                localStorage.removeItem(key);
                save(null);
                status("");
                fail("");
              }}
            >
              Disconnect
            </button>
          )}
        </section>
      </form>
      <p>
        Checks every five minutes while the dashboard is open. Disconnecting
        keeps imported reports.
      </p>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </details>
  );
}
export function PRs({ runs, pick }) {
  const items = pullRequests(runs);
  if (!items.length) return null;
  return (
    <details className="ciPulls" open>
      <summary>Pull requests · latest run per PR</summary>
      {items.map(({ run, prior, regressions, recovered }) => (
        <section key={run.id}>
          <a
            href={"https://github.com/" + run.git.repo + "/pull/" + run.git.pr}
            target="_blank"
            rel="noreferrer"
          >
            PR #{run.git.pr}
          </a>
          <code>
            {run.git.branch} → {run.git.base}
          </code>
          <span className="grow">
            {prior
              ? prior.git.sha === run.git.baseSha
                ? "Exact base commit"
                : "Earlier target branch run"
              : "No target branch report"}
          </span>
          {prior && (
            <span className={regressions ? "warn" : "suiteGood"}>
              {regressions} {regressions === 1 ? "regression" : "regressions"} ·{" "}
              {recovered} recovered
            </span>
          )}
          <button onClick={() => pick(run.id)}>Inspect #{run.id}</button>
        </section>
      ))}
    </details>
  );
}
export function Commit({ run }) {
  const g = run.git;
  if (!g) return null;
  const url = "https://github.com/" + g.repo;
  return (
    <p>
      <a href={url + "/actions/runs/" + g.run} target="_blank" rel="noreferrer">
        Run #{run.id}
      </a>{" "}
      · {g.branch} ·{" "}
      <a
        href={url + "/commit/" + g.sha}
        title={g.sha}
        target="_blank"
        rel="noreferrer"
      >
        {g.sha.slice(0, 10)}
      </a>{" "}
      {g.pr && " · PR #" + g.pr + " → " + g.base}
    </p>
  );
}
