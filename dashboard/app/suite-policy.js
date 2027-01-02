import { useEffect, useState } from "react";
import { request } from "./suite-request";
export default function SuitePolicy({ suite: s, reload, busy }) {
  const [versions, set] = useState(null),
    [version, choose] = useState(s.pin?.version ?? 0),
    [doc, show] = useState(null),
    [mapping, map] = useState(s.pin?.mapping ?? s.members.map(() => "")),
    [error, fail] = useState(""),
    [saving, lock] = useState(false);
  useEffect(() => {
    let live = true;
    request("policyList")
      .then((r) => {
        if (live) set(r.versions);
      })
      .catch((e) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (!version) return;
    let live = true;
    request("policyRead", { version })
      .then((r) => {
        if (live) show(r.doc);
      })
      .catch((e) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, [version]);
  async function apply() {
    lock(true);
    try {
      await request("bind", {
        id: s.id,
        target: s.target,
        version: version || null,
        mapping,
      });
      reload(s.id);
    } catch (e) {
      fail(e.message);
      lock(false);
    }
  }
  const pinned = versions?.find((v) => v.id === s.pin?.version);
  const dirty =
    version !== (s.pin?.version ?? 0) ||
    (version && JSON.stringify(mapping) !== JSON.stringify(s.pin?.mapping));
  return (
    <details className="suitePolicy">
      <summary>
        Comparison policy ·{" "}
        {pinned
          ? pinned.name + " v" + pinned.revision
          : s.pin
            ? "Pinned"
            : "Suite rules"}
      </summary>
      <p>
        Pin a version for future manual, scheduled and CI runs. Policy defaults
        replace the suite rules.
      </p>
      <section className="suiteFields">
        <label>
          Policy version
          <select
            disabled={busy || saving || !versions}
            value={version}
            onChange={(e) => {
              const id = Number(e.target.value);
              choose(id);
              show(null);
              fail("");
              map(
                id === s.pin?.version ? s.pin.mapping : s.members.map(() => ""),
              );
            }}
          >
            <option value="0">Use original suite rules</option>
            {versions?.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name} · v{v.revision}
              </option>
            ))}
          </select>
        </label>
        <button
          disabled={busy || saving || !dirty || (!!version && !doc)}
          onClick={apply}
        >
          {saving ? "Saving…" : version ? "Apply version" : "Detach policy"}
        </button>
      </section>
      {versions?.length === 0 && (
        <p>Save a version in Policies to use it here.</p>
      )}
      {version > 0 &&
        doc &&
        s.members.map((m, i) => (
          <section className="suiteFields" key={m.id}>
            <label>
              #{m.id} GET {m.uri}
              <select
                disabled={busy || saving}
                value={mapping[i]}
                onChange={(e) => map(mapping.with(i, e.target.value))}
              >
                <option value="">Policy defaults</option>
                {Object.keys(doc.endpoints).map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </label>
          </section>
        ))}
      {!!dirty && (
        <p>Pending edits. Runs use the saved settings until you apply.</p>
      )}
      {error && <p role="alert">{error}</p>}
    </details>
  );
}
