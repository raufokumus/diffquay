import { useState, useEffect } from "react";
import { ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import Downloads from "./downloads";
import BatchResults from "./batch-results";
const percent = (n) => (n == null ? "—" : n + "%");
function Trend({ runs, active, pick, metric, label }) {
  const points = runs.slice().reverse();
  const x = (i) => (points.length === 1 ? 50 : (100 * i) / (points.length - 1));
  const valid = (r) => r && !r.stopped && r[metric] != null;
  const index = points.findIndex((r) => r.id === active.id),
    prev = points[index - 1];
  const delta =
    valid(prev) && valid(active)
      ? Math.round((active[metric] - prev[metric]) * 10) / 10
      : null;
  return (
    <div className={"trend " + metric}>
      <small>{label}</small>
      <section>
        <strong>{percent(active[metric])}</strong>
        {delta !== null && (
          <span>
            {delta > 0 ? "+" : ""}
            {delta} pp vs previous
          </span>
        )}
      </section>
      <div className="plot">
        {[100, 50, 0].map((n) => (
          <span style={{ top: 100 - n + "%" }} key={n}>
            {n}%
          </span>
        ))}
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {points.map((r, i) =>
            valid(r) && valid(points[i - 1]) ? (
              <line
                key={r.id}
                x1={x(i - 1)}
                y1={100 - points[i - 1][metric]}
                x2={x(i)}
                y2={100 - r[metric]}
                stroke="currentColor"
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
              />
            ) : null,
          )}
        </svg>
        {points.map((r, i) => (
          <button
            key={r.id}
            className={valid(r) ? "point" : "gap"}
            title={
              "#" +
              r.id +
              " · " +
              r.created +
              " UTC · " +
              (r.stopped ? "Stopped" : percent(r[metric]))
            }
            aria-label={label + " run " + r.id}
            aria-pressed={active.id === r.id}
            style={{
              left: x(i) + "%",
              top: valid(r) ? 100 - r[metric] + "%" : "50%",
            }}
            onClick={() => pick(r.id)}
          />
        ))}
      </div>
      <section>
        <span>#{points[0].id}</span>
        <div className="grow" />
        <span>
          {points.length === 1 ? "First run" : "#" + points.at(-1).id}
        </span>
      </section>
    </div>
  );
}
export default function RunHistory({ initial }) {
  const [request, load] = useState(initial || {}),
    [data, set] = useState(null),
    [error, fail] = useState(false),
    [detail, inspect] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    fail(false);
    inspect(null);
    fetch("/api/runs?" + new URLSearchParams(request), {
      signal: controller.signal,
      cache: "no-store",
    })
      .then((res) => {
        if (!res.ok) throw Error();
        return res.json();
      })
      .then((d) => {
        if (!controller.signal.aborted) set(d);
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true);
      });
    return () => controller.abort();
  }, [request]);
  if (error)
    return (
      <button onClick={() => load({ ...request })}>
        Could not read history. Retry
      </button>
    );
  if (!data) return <p>Loading history…</p>;
  if (!data.group)
    return (
      <div className="empty">
        <h2>No validation runs yet</h2>
        <p>
          Validate a response or run a batch in the explorer to start a trend.
        </p>
      </div>
    );
  const { groups, group, runs, active, rows, offset } = data;
  function pick(id) {
    load({ series: group.series, id, offset });
  }
  return (
    <div className="past">
      <section>
        <select
          aria-label="Test series"
          value={group.series}
          onChange={(e) => load({ series: e.target.value })}
        >
          {groups.map((g) => (
            <option key={g.series} value={g.series}>
              {g.title} v{g.version} · {g.target} · {g.kind} ({g.total}) ·{" "}
              {g.series.slice(0, 6)}
            </option>
          ))}
        </select>
        <div className="grow" />
        <span>
          {group.n} {group.n === 1 ? "run" : "runs"}
        </span>
        <button
          aria-label="Refresh runs"
          onClick={() => load({ series: group.series })}
        >
          <RefreshCw />
        </button>
      </section>
      <p>
        Same file, origin, mode and operation list. Path values can vary. Gaps
        mark stopped runs or unavailable scores.
      </p>
      {active && (
        <>
          <div className="trends">
            {["score", "coverage"].map((m, i) => (
              <Trend
                key={m}
                runs={runs}
                active={active}
                pick={pick}
                metric={m}
                label={i ? "COVERAGE" : "COMPATIBILITY"}
              />
            ))}
          </div>
          <section className="pickrun">
            <button
              aria-label="Older runs"
              disabled={offset + 30 >= group.n}
              onClick={() =>
                load({ series: group.series, offset: offset + 30 })
              }
            >
              <ChevronLeft />
            </button>
            <select
              aria-label="Saved run"
              value={active.id}
              onChange={(e) => pick(+e.target.value)}
            >
              {runs.map((r) => (
                <option key={r.id} value={r.id}>
                  #{r.id} · {r.created} UTC ·{" "}
                  {r.stopped ? "Stopped" : percent(r.score)}
                </option>
              ))}
            </select>
            <button
              aria-label="Newer runs"
              disabled={!offset}
              onClick={() =>
                load({ series: group.series, offset: offset - 30 })
              }
            >
              <ChevronRight />
            </button>
          </section>
          <Downloads id={active.id} />
          <BatchResults
            batch={{ rows, target: group.target }}
            inspect={(op, response) => inspect({ op, response })}
          />
          {detail && (
            <div className="verdict">
              <strong>
                {detail.op.Method} {detail.op.Path}
              </strong>
              {detail.response?.Issues.map((s, i) => (
                <code key={i}>{s}</code>
              ))}
              <p>
                {rows.find((r) => r.op === detail.op)?.reason ||
                  rows.find((r) => r.op === detail.op)?.state}
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
