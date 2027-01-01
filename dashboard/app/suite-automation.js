import { useState } from "react";
import { validLimit } from "./suite-metrics.mjs";

export default function Automation({ suite, settings, busy, save }) {
  const [minutes, interval] = useState(String(settings.minutes));
  const [budget, limit] = useState(String(settings.budget ?? ""));
  const [notify, mode] = useState(settings.notify);
  const [saving, set] = useState(false),
    [message, show] = useState("");
  const ms = budget === "" ? null : Number(budget);
  const valid =
    minutes !== "" &&
    Number.isInteger(+minutes) &&
    +minutes >= 0 &&
    +minutes <= 10080 &&
    validLimit(ms) &&
    (notify === "off" || settings.configured);
  async function apply() {
    set(true);
    show("");
    try {
      await save({ minutes: +minutes, budget: ms, notify });
      show("Automation saved.");
    } catch (e) {
      show(e.message);
    } finally {
      set(false);
    }
  }
  return (
    <details className="automation">
      <summary>
        Automation ·{" "}
        {settings.minutes
          ? "Every " + settings.minutes + " min"
          : "Schedule off"}{" "}
        · Webhook {settings.notify} · Suite #{suite.id}
      </summary>
      {settings.minutes > 0 && (
        <p className={settings.online ? "" : "warn"}>
          {settings.online
            ? "Next due " + new Date(settings.due).toLocaleString()
            : "Scheduler offline. Start the worker to resume runs."}
        </p>
      )}
      <section className="suiteFields">
        <label>
          Interval in minutes (0 disables)
          <input
            type="number"
            min="0"
            max="10080"
            value={minutes}
            onChange={(e) => interval(e.target.value)}
          />
        </label>
        <label>
          Scheduled limit (ms)
          <input
            type="number"
            min="1"
            max="60000"
            placeholder="Off"
            value={budget}
            onChange={(e) => limit(e.target.value)}
          />
        </label>
        <label>
          Webhook notifications
          <select value={notify} onChange={(e) => mode(e.target.value)}>
            <option value="off">Off</option>
            <option disabled={!settings.configured} value="failed">
              Failures and errors
            </option>
            <option disabled={!settings.configured} value="all">
              Every run
            </option>
          </select>
        </label>
        <button disabled={saving || busy || !valid} onClick={apply}>
          Save automation
        </button>
      </section>
      <p>
        Scheduling sends real GET requests to {suite.target} with the saved
        rules. Saving resets the next due time. Webhooks cover manual, scheduled
        and CI runs.
      </p>
      {!settings.configured && (
        <p>
          Set DIFFQUAY_WEBHOOK_URL on the server and worker to enable delivery.
        </p>
      )}
      {!valid && (
        <p role="alert">
          Use 0–10080 whole minutes, an optional 1–60000 ms limit and an
          available webhook option.
        </p>
      )}
      {message && <p role="status">{message}</p>}
      <p>CI command from the dashboard directory</p>
      <code>
        node app/suite-runner.mjs run --suite {suite.id} --target {suite.target}
        {settings.budget ? " --limit " + settings.budget : ""}
      </code>
    </details>
  );
}
