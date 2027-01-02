import PolicyLibrary from "./policy-library";
import { useRef, useState } from "react";
import { Download, Upload, Plus, Trash2, X } from "lucide-react";
import {
  initial,
  maxBytes,
  parsePolicy,
  serialize,
  validPath,
} from "./policy.mjs";
import "./policy.css";

export default function PolicyStudio() {
  const [doc, setDoc] = useState(initial),
    [active, select] = useState(""),
    [path, setPath] = useState(""),
    [message, notify] = useState(""),
    [busy, setBusy] = useState(false);
  const file = useRef();
  const { defaults = {}, endpoints } = doc;
  const names = Object.keys(endpoints);
  const rules = active ? endpoints[active] : defaults;
  const base = { ...initial.defaults, ...defaults };
  const effective = { ...base, ...rules };
  let error = "",
    json;
  try {
    json = serialize(doc);
  } catch (e) {
    error = e.message;
    json = JSON.stringify(doc, null, 2);
  }
  function change(key, value) {
    const next = { ...rules, [key]: value };
    if (value === undefined) delete next[key];
    setDoc(
      active
        ? { ...doc, endpoints: { ...endpoints, [active]: next } }
        : { ...doc, defaults: next },
    );
  }
  function add(e) {
    e.preventDefault();
    if (!validPath(path))
      return notify("Enter an exact relative .json path without wildcards.");
    if (Object.hasOwn(endpoints, path))
      return notify("This endpoint already exists.");
    setDoc({ ...doc, endpoints: { ...endpoints, [path]: {} } });
    select(path);
    setPath("");
    notify("");
  }
  function remove() {
    if (!confirm("Remove rules for " + active + "?")) return;
    const next = { ...endpoints };
    delete next[active];
    setDoc({ ...doc, endpoints: next });
    select("");
    notify("");
  }
  async function load(e) {
    const input = e.target,
      f = input.files[0];
    input.value = "";
    if (!f) return;
    setBusy(true);
    notify("");
    try {
      if (f.size > maxBytes) throw Error("Policy exceeds 1 MiB.");
      const next = parsePolicy(
        new TextDecoder("utf-8", { fatal: true }).decode(await f.arrayBuffer()),
      );
      if (
        doc !== initial &&
        !confirm("Replace the current policy with " + f.name + "?")
      )
        return;
      setDoc(next);
      select("");
      setPath("");
    } catch (err) {
      notify("Import failed. " + err.message);
    } finally {
      setBusy(false);
    }
  }
  function download() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([json], { type: "application/json" }),
    );
    a.download = "diffquay-policy.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  const paths = effective.ignore;
  const inherited = active && rules.ignore === undefined;
  return (
    <article className="studio">
      <section>
        <h1 className="grow">Policy Studio</h1>
        <input
          ref={file}
          type="file"
          hidden
          accept=".json,application/json"
          onChange={load}
        />
        <button disabled={busy} onClick={() => file.current.click()}>
          <Upload />
          {busy ? "Reading…" : "Import JSON"}
        </button>
        <button
          className="publish"
          disabled={busy || !!error}
          onClick={download}
        >
          <Download />
          Export JSON
        </button>
      </section>
      <PolicyLibrary
        doc={doc}
        disabled={busy}
        invalid={!!error}
        replace={(next) => {
          setDoc(next);
          select("");
          setPath("");
          notify("");
        }}
      />
      {message && <p role="alert">{message}</p>}
      <div className="workspace">
        <div>
          <button
            className="snapshot"
            aria-pressed={!active}
            onClick={() => select("")}
          >
            Default rules
          </button>
          <h3>Endpoints · {names.length}</h3>
          <form onSubmit={add}>
            <input
              aria-label="Snapshot path"
              placeholder="orders/list.json"
              value={path}
              onChange={(e) => {
                setPath(e.target.value);
                notify("");
              }}
            />
            <button aria-label="Add endpoint">
              <Plus />
            </button>
          </form>
          {!names.length && (
            <p>Enter a .json path to override defaults for one endpoint.</p>
          )}
          <div className="snapshots">
            {names.map((name) => (
              <button
                key={name}
                className="snapshot"
                aria-pressed={active === name}
                onClick={() => select(name)}
              >
                {name}
              </button>
            ))}
          </div>
        </div>
        <div>
          <section>
            <h2 className="grow">{active || "Default rules"}</h2>
            {active && (
              <button aria-label="Remove endpoint" onClick={remove}>
                <Trash2 />
              </button>
            )}
          </section>
          <p>
            {active
              ? "Unset fields follow the default rules."
              : "Applied to every snapshot unless overridden."}
          </p>
          <label>
            Strict comparison
            <select
              value={String(rules.strict ?? (active ? "" : "false"))}
              onChange={(e) =>
                change(
                  "strict",
                  e.target.value === "" ? undefined : e.target.value === "true",
                )
              }
            >
              {active && (
                <option value="">Inherit · {base.strict ? "On" : "Off"}</option>
              )}
              <option value="true">On</option>
              <option value="false">Off</option>
            </select>
          </label>
          <label>
            Maximum changes
            <input
              type="text"
              inputMode="numeric"
              placeholder={active ? "Inherit · " + base.maxChanges : "0"}
              value={rules.maxChanges ?? ""}
              onChange={(e) => {
                const v = e.target.value;
                change(
                  "maxChanges",
                  v === "" ? undefined : /^\d{1,10}$/.test(v) ? Number(v) : v,
                );
              }}
            />
          </label>
          <label>
            Ignored JSON pointers
            <select
              value={inherited ? "inherit" : "custom"}
              onChange={(e) =>
                change(
                  "ignore",
                  e.target.value === "inherit" ? undefined : [...paths],
                )
              }
            >
              {active && (
                <option value="inherit">
                  Inherit · {base.ignore.length} paths
                </option>
              )}
              <option value="custom">{active ? "Override" : "Custom"}</option>
            </select>
          </label>
          {paths.map((p, i) => (
            <section key={i}>
              <input
                aria-label={"Pointer " + (i + 1)}
                disabled={!!inherited}
                value={p}
                placeholder="/items/*/id"
                onChange={(e) =>
                  change("ignore", paths.with(i, e.target.value))
                }
              />
              {!inherited && (
                <button
                  aria-label={"Remove pointer " + (i + 1)}
                  onClick={() =>
                    change(
                      "ignore",
                      paths.filter((_, j) => i !== j),
                    )
                  }
                >
                  <X />
                </button>
              )}
            </section>
          ))}
          {!inherited && (
            <button
              disabled={paths.length >= 32}
              onClick={() => change("ignore", [...paths, ""])}
            >
              <Plus />
              Add pointer
            </button>
          )}
          <p>
            Use /items/*/id to skip each item’s ID.
            {active && " An empty override clears inherited paths."}
          </p>
        </div>
        <div>
          <section>
            <h2 className="grow">Live JSON</h2>
            <small>{error ? "Invalid" : "Valid · v1"}</small>
          </section>
          {error && <p role="alert">{error}</p>}
          <pre>{json}</pre>
          <p>Run in CI</p>
          <code>
            diffquay diff --batch --policy diffquay-policy.json before after
          </code>
        </div>
      </div>
    </article>
  );
}
