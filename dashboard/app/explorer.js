import { useState, useRef } from "react";
import { FileCode2, Upload, Play, Search } from "lucide-react";
export default function Explorer() {
  const input = useRef();
  const [doc, set] = useState(null),
    [op, choose] = useState(null),
    [query, search] = useState(""),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [target, origin] = useState("http://localhost:3000"),
    [params, fill] = useState({}),
    [result, show] = useState(null);
  function select(x) {
    choose(x);
    fill({});
    show(null);
    fail("");
  }
  async function submit(file, live = false) {
    wait(true);
    fail("");
    show(null);
    try {
      if (file?.size > 2097152) throw Error("Choose a file up to 2 MiB.");
      const body = live
        ? { spec: doc.spec, path: op.Path, target, params }
        : file
          ? { spec: await file.text() }
          : { demo: true };
      const res = await fetch("/api/explore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const d = await res.json();
      if (!res.ok) throw Error(d.error || "Could not read the contract.");
      if (live) show(d);
      else {
        set({
          ...d,
          spec: body.spec || d.spec,
          name: file?.name || "Sample contract",
        });
        search("");
        select(d.operations.find((x) => x.Method === "GET") || d.operations[0]);
      }
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  const filtered = doc?.operations.filter((x) =>
    (x.Method + " " + x.Path + " " + x.Summary)
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  return (
    <article className="explorer">
      <section>
        <h1>Contract explorer</h1>
        <div className="grow" />
        <input
          hidden
          type="file"
          accept=".json,.yaml,.yml"
          ref={input}
          onChange={(e) => {
            const f = e.target.files[0];
            e.target.value = "";
            if (f) submit(f);
          }}
        />
        <button disabled={busy} onClick={() => submit(null)}>
          Load example
        </button>
        <button
          disabled={busy}
          className="primary"
          onClick={() => input.current.click()}
        >
          <Upload />
          Open contract
        </button>
      </section>
      <p>
        Swagger 2.0 or OpenAPI 3.0.x · JSON / YAML · 2 MiB max · Local session
        only
      </p>
      {error && <p role="alert">{error}</p>}
      {!doc ? (
        <div className="empty">
          <FileCode2 />
          <h2>{busy ? "Reading contract…" : "Inspect an API contract"}</h2>
          <p>
            Open a self-contained file to browse operations and validate a live
            GET response.
          </p>
        </div>
      ) : (
        <>
          <section className="meta">
            <FileCode2 />
            <strong>{doc.title}</strong>
            <span>
              v{doc.version} · {doc.name}
            </span>
            <div className="grow" />
            <b>
              {doc.operations.length}{" "}
              {doc.operations.length === 1 ? "operation" : "operations"}
            </b>
          </section>
          <div className="catalog">
            <div>
              <section className="search">
                <Search />
                <input
                  aria-label="Search operations"
                  placeholder="Search method or path"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
              </section>
              <div className="scroll">
                {filtered.map((x) => (
                  <button
                    disabled={busy}
                    key={x.Method + x.Path}
                    className={op === x ? "chosen" : ""}
                    onClick={() => select(x)}
                  >
                    <b>{x.Method}</b>
                    <code>{x.Path}</code>
                  </button>
                ))}
                {!filtered.length && <p>No matching operations</p>}
              </div>
            </div>
            {op && (
              <aside>
                <h2>
                  <b>{op.Method}</b> {op.Path}
                </h2>
                <p>{op.Summary}</p>
                <small>DOCUMENTED RESPONSES</small>
                {Object.entries(op.Responses).map(([code, types]) => (
                  <div className="response" key={code}>
                    <code>{code}</code>
                    <span>{types.join(", ") || "No body"}</span>
                  </div>
                ))}
                {op.Method === "GET" ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      submit(null, true);
                    }}
                  >
                    <label>
                      Local API origin
                      <input
                        required
                        disabled={busy}
                        value={target}
                        onChange={(e) => {
                          origin(e.target.value);
                          show(null);
                        }}
                      />
                    </label>
                    {op.Params.map((k) => (
                      <label key={k}>
                        Path parameter · {k}
                        <input
                          required
                          disabled={busy}
                          value={Object.hasOwn(params, k) ? params[k] : ""}
                          onChange={(e) => {
                            fill({ ...params, [k]: e.target.value });
                            show(null);
                          }}
                        />
                      </label>
                    ))}
                    <button className="primary" disabled={busy}>
                      <Play />
                      {busy ? "Working…" : "Validate response"}
                    </button>
                    <p>
                      Sends one GET without credentials or query parameters. Use
                      a trusted local API.
                    </p>
                    {result && (
                      <div role="status" className="verdict">
                        <strong className={result.Issues.length ? "warn" : ""}>
                          {result.Issues.length
                            ? "Contract mismatch"
                            : result.Checked
                              ? "Response matches"
                              : "Body not verified"}
                        </strong>
                        <p>
                          HTTP {result.Status} · {result.Millis} ms
                        </p>
                        {result.Issues.map((x, i) => (
                          <code key={i}>{x}</code>
                        ))}
                        {!result.Checked && !result.Issues.length && (
                          <p>Requires a documented JSON response schema.</p>
                        )}
                      </div>
                    )}
                  </form>
                ) : (
                  <p>
                    Read-only preview. Live validation is available for GET
                    operations.
                  </p>
                )}
              </aside>
            )}
          </div>
        </>
      )}
    </article>
  );
}
