import { metrics, series, plot, value, difference } from "./suite-metrics.mjs";
import Downloads from "./downloads";
export default function Charts({ runs, index, prior, imported = false }) {
  function point(run) {
    const p = metrics(run);
    if (imported) p.limit = run.limit;
    return p;
  }
  const points = runs.slice(index).reverse().map(point);
  const current = points.at(-1),
    base = prior && point(prior);
  return (
    <>
      <div className="suiteCharts">
        {series.map(([key, label, unit]) => {
          const dots = plot(points, key);
          return (
            <div key={key}>
              <section>
                <span>{label}</span>
                <div className="grow" />
                {base && (
                  <span title={"Difference from #" + base.id}>
                    {difference(current, base, key)}
                  </span>
                )}
              </section>
              <strong>{value(current[key], unit)}</strong>
              <svg
                viewBox="0 0 280 72"
                role="img"
                aria-label={
                  label +
                  " by run. " +
                  dots
                    .map((d) => "#" + d.id + " " + value(d.n, unit))
                    .join(", ")
                }
              >
                <path
                  d="M0 7H280 M0 36H280 M0 65H280"
                  stroke="var(--line)"
                  fill="none"
                />
                {dots.map(
                  (d, i) =>
                    d.y != null && (
                      <g key={d.id}>
                        {dots[i - 1]?.y != null && (
                          <line
                            x1={dots[i - 1].x}
                            x2={d.x}
                            y1={dots[i - 1].y}
                            y2={d.y}
                            stroke="currentColor"
                            strokeWidth="2"
                          />
                        )}
                        <circle
                          cx={d.x}
                          cy={d.y}
                          r={d.id === base?.id ? 4 : 3}
                          fill={
                            d.id === base?.id ? "var(--ink)" : "currentColor"
                          }
                        >
                          <title>
                            #{d.id} · {value(d.n, unit)}
                          </title>
                        </circle>
                      </g>
                    ),
                )}
              </svg>
              <section>
                <span>#{points[0].id}</span>
                <div className="grow" />
                <span>
                  {points.length === 1 ? "First point" : "#" + current.id}
                </span>
              </section>
            </div>
          );
        })}
      </div>
      <p>
        Run #{current.id} · Limit{" "}
        {current.limit == null ? "off" : current.limit + " ms"} · {current.slow}{" "}
        over limit
        {base &&
          " · Compared with #" +
            base.id +
            " (limit " +
            (base.limit == null ? "off" : base.limit + " ms") +
            ")"}
      </p>
      {base && base.limit !== current.limit && (
        <p className="warn">
          Limits differ. A faster response can still fail a stricter limit.
        </p>
      )}
      <p>
        Slow responses and errors fail the check. Only timed responses count
        toward latency. P95 uses the nearest rank. Changes in pass rate use
        percentage points.
      </p>
      {!imported && (
        <Downloads key={current.id} id={current.id} suite baseline={base?.id} />
      )}
    </>
  );
}
