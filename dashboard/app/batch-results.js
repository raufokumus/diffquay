import { summarize } from "./batch.mjs";
export default function BatchResults({ batch, inspect, running }) {
  const { rows, target } = batch;
  const { counts, score, coverage, checked } = summarize(rows);
  const done = rows.length - counts.Pending - counts.Running;
  return (
    <div className="batchReport">
      <section>
        <strong>
          {running
            ? "Checking responses"
            : counts.Cancelled
              ? "Stopped"
              : "Validation results"}
        </strong>
        <span>{target}</span>
        <div className="grow" />
        <span aria-live="polite">
          {done} / {rows.length} processed
        </span>
      </section>
      <div className="metrics">
        <div>
          <small>COMPATIBILITY</small>
          <strong>{score === null ? "—" : score + "%"}</strong>
          <span>
            {counts.Match} of {checked} conclusive checks matched
          </span>
        </div>
        <div>
          <small>COVERAGE</small>
          <strong>{coverage}%</strong>
          <span>
            {checked} of {rows.length} operations checked
          </span>
        </div>
        <div className="distribution">
          <div>
            {Object.entries(counts).map(
              ([k, n]) =>
                n > 0 && <i key={k} data-state={k} style={{ flex: n }} />,
            )}
          </div>
          <section>
            {Object.entries(counts).map(
              ([k, n]) =>
                n > 0 && (
                  <span key={k} data-state={k}>
                    {n} {k}
                  </span>
                ),
            )}
          </section>
        </div>
      </div>
      <div className="batchRows">
        {rows.map(({ op, state, response, reason }) => (
          <button
            disabled={running}
            key={op.Method + op.Path}
            onClick={() => inspect(op, response)}
          >
            <b data-state={state}>{state}</b>
            <code>
              {op.Method} {op.Path}
            </code>
            <span>
              {response &&
                "HTTP " + response.Status + " · " + response.Millis + " ms"}
            </span>
            <span>
              {reason ||
                response?.Issues[0] ||
                (state === "Unverified" ? "No verifiable JSON schema" : "")}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
