import Profiles, { sameRules } from "./replay-profiles";
import { SlidersHorizontal, RotateCcw } from "lucide-react";
import { useState } from "react";
import { defaults, ruleError } from "./rules.mjs";

export default function Rules({ target, rules, change, busy, open, toggle }) {
  const [selected, select] = useState(null);
  const [applied, setApplied] = useState(null);
  const [text, setText] = useState("");
  const [strict, setStrict] = useState(false);
  const draft = {
    strict,
    ignore: [...new Set(text.split("\n").filter(Boolean))],
  };
  const error = ruleError(draft);
  function edit() {
    select(null);
    setText(rules.ignore.join("\n"));
    setStrict(rules.strict);
    toggle(true);
  }
  const active = applied || rules.strict || rules.ignore.length > 0;
  return (
    <>
      <button
        type="button"
        className={active ? "chosen" : ""}
        aria-expanded={open}
        disabled={busy}
        onClick={() => (open ? toggle(false) : edit())}
      >
        <SlidersHorizontal /> Rules
        {active && (
          <b>
            {applied && <span className="profileBadge">{applied.name} · </span>}
            {rules.strict ? "Strict" : "Default"} · {rules.ignore.length}{" "}
            excluded
          </b>
        )}
      </button>
      {open && (
        <form
          className="rulePanel"
          onSubmit={(e) => {
            e.preventDefault();
            if (!error) {
              setApplied(
                selected && sameRules(selected.rules, draft) ? selected : null,
              );
              change(draft);
              toggle(false);
            }
          }}
        >
          <Profiles
            target={target}
            draft={draft}
            invalid={!!error}
            applied={applied}
            select={select}
            selected={selected}
            load={(r) => {
              setText(r.ignore.join("\n"));
              setStrict(r.strict);
            }}
            onDelete={(id) => {
              if (applied?.id === id) setApplied(null);
            }}
          />
          <strong>Comparison rules</strong>
          <p>
            Applies to every request in this replay. HTTP status and body
            presence are always checked.
          </p>
          <label>
            <input
              type="checkbox"
              checked={strict}
              onChange={(e) => setStrict(e.target.checked)}
            />{" "}
            Strict mode
          </label>
          <p>Also flag added fields and array length changes.</p>
          <label htmlFor="ignoredPaths">Excluded paths</label>
          <textarea
            id="ignoredPaths"
            rows={3}
            spellCheck={false}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={"/meta/requestId\n/items/*/id"}
          />
          <p>
            One path per line. Use /items/*/id for every array item. Use ~1 for
            / and ~0 for ~. Paths are saved in reports. Exclusions do not redact
            data.
          </p>
          {error && (
            <p role="alert" className="warn">
              {error}
            </p>
          )}
          <section>
            <button
              type="button"
              onClick={() => {
                setApplied(null);
                change(defaults);
                toggle(false);
              }}
            >
              <RotateCcw />
              Reset rules
            </button>
            <div className="grow" />
            <button type="button" onClick={() => toggle(false)}>
              Cancel
            </button>
            <button className="primary" disabled={!!error}>
              Apply rules
            </button>
          </section>
        </form>
      )}
    </>
  );
}
