import { useEffect, useState, useRef } from "react";
import { Bookmark, Trash2, Download, Upload } from "lucide-react";
import { importProfile, portableProfile, profileNameOK } from "./rules.mjs";
import { localOrigin } from "./guard.mjs";

async function request(input, signal) {
  const response = await fetch("/api/profiles", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
    signal,
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.error || "Cannot access profiles.");
  return result;
}

export function sameRules(a, b) {
  return (
    a.strict === b.strict &&
    a.ignore.length === b.ignore.length &&
    a.ignore.every((path) => b.ignore.includes(path))
  );
}

export default function Profiles({
  target,
  draft,
  invalid,
  load,
  applied,
  select,
  selected,
  onDelete,
}) {
  const [list, setList] = useState([]);
  const [name, rename] = useState("");
  const [pending, wait] = useState(true);
  const [error, fail] = useState("");
  const [notice, notify] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    request({ action: "list" }, controller.signal)
      .then(({ list }) => {
        setList(list);
        const match = list.find(
          (p) => p.id === applied?.id && p.revision === applied.revision,
        );
        if (match) {
          select(match);
          rename(match.name);
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) fail(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) wait(false);
      });
    return () => controller.abort();
  }, [applied, select]);
  const other = selected && selected.target !== target;
  const here = list.filter((p) => p.target === target);
  const elsewhere = list.filter((p) => p.target !== target);
  const valid = localOrigin(target);
  const disabled = pending || invalid || !valid || !name.trim();
  const input = useRef(null);
  async function readFile(event) {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) return;
    wait(true);
    fail("");
    notify("");
    try {
      if (file.size > 65536) throw Error("Profile exceeds 64 KiB.");
      const text = new TextDecoder("utf-8", { fatal: true }).decode(
        await file.arrayBuffer(),
      );
      const profile = importProfile(text);
      if (!input.current) return;
      select(null);
      rename(profile.name);
      load(profile.rules);
      notify("Imported as a draft. Review the rules, then save or apply them.");
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  function download() {
    const profile = portableProfile(name, draft);
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(profile, null, 2) + "\n"], {
        type: "application/json",
      }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download =
      "diffquay-" +
      (profile.name.replace(/[^a-z0-9_-]+/gi, "-") || "profile") +
      ".json";
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    fail("");
    notify("Exported the current name and rules without the target address.");
  }
  function choose(id) {
    const p = list.find((x) => x.id === Number(id));
    select(p || null);
    rename(p?.name || "");
    if (p) load(p.rules);
    notify("");
    fail("");
  }
  async function save(action) {
    if (
      action === "remove" &&
      !window.confirm(
        'Delete "' +
          selected.name +
          '" from ' +
          target +
          "? Existing reports will keep their rules.",
      )
    )
      return;
    wait(true);
    fail("");
    notify("");
    try {
      const { profile, removed } = await request({
        action,
        target,
        ...(action !== "create"
          ? { id: selected.id, revision: selected.revision }
          : {}),
        ...(action !== "remove" ? { name, rules: draft } : {}),
      });
      if (removed) {
        setList(list.filter((p) => p.id !== removed));
        select(null);
        rename("");
        onDelete(removed);
        notify("Profile deleted. Draft rules are still available.");
      } else {
        setList(
          [...list.filter((p) => p.id !== profile.id), profile].sort((a, b) =>
            a.name.localeCompare(b.name),
          ),
        );
        select(profile);
        rename(profile.name);
        notify("Saved locally. Choose Apply rules to use this profile.");
      }
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="profileBox">
      <section>
        <strong>
          <Bookmark />
          Comparison profiles
        </strong>
        <div className="grow" />
        <input
          hidden
          type="file"
          ref={input}
          accept=".json,application/json"
          aria-label="Profile file"
          onChange={readFile}
        />
        <button
          type="button"
          disabled={pending}
          onClick={() => input.current.click()}
        >
          <Upload />
          Import JSON
        </button>
        <button
          type="button"
          disabled={pending || invalid || !profileNameOK(name)}
          onClick={download}
        >
          <Download />
          Export JSON
        </button>
      </section>
      <div className="profileFields">
        <label>
          Saved profile
          <select
            disabled={pending}
            value={selected?.id ?? ""}
            onChange={(e) => choose(e.target.value)}
          >
            <option value="">{pending ? "Loading…" : "Custom rules"}</option>
            {here.length > 0 && (
              <optgroup label="This target">
                {here.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </optgroup>
            )}
            {elsewhere.length > 0 && (
              <optgroup label="Other targets">
                {elsewhere.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {p.target}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </label>
        <label>
          Profile name
          <input
            disabled={pending}
            maxLength={64}
            placeholder="e.g. Billing API"
            value={name}
            onChange={(e) => {
              rename(e.target.value);
              fail("");
              notify("");
            }}
          />
        </label>
      </div>
      <section>
        <button
          type="button"
          disabled={!!disabled}
          onClick={() => save("create")}
        >
          {selected ? "Save as new" : "Save profile"}
        </button>
        {selected && !other && (
          <>
            <button
              type="button"
              disabled={
                !!disabled ||
                (name.trim() === selected.name &&
                  sameRules(draft, selected.rules))
              }
              onClick={() => save("update")}
            >
              Update profile
            </button>
            <button
              type="button"
              className="warn"
              disabled={pending}
              onClick={() => save("remove")}
            >
              <Trash2 /> Delete
            </button>
          </>
        )}
      </section>
      <p>
        {!valid
          ? "Enter a valid local replay target before saving."
          : other
            ? "From " +
              selected.target +
              ". Apply to " +
              target +
              " or save a separate copy."
            : "Saved in local SQLite for " +
              target +
              ". Selecting a profile previews its rules."}
      </p>
      {error && (
        <p role="alert" className="warn">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
    </div>
  );
}
