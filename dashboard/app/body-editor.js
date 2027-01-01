import { preview } from "./privacy.mjs";
export default function BodyEditor({ raw, change, disabled }) {
  const masked = preview(raw);
  return (
    <div className="bodyEditor">
      <label>
        JSON request body
        <textarea
          autoComplete="off"
          spellCheck={false}
          disabled={disabled}
          value={raw}
          onChange={(e) => change(e.target.value)}
          placeholder='{"name":"Example"}'
        />
      </label>
      <p>
        Original JSON goes to the test API. The editor shows your input. Use
        test values only.
      </p>
      {masked ? (
        <details>
          <summary>Masked preview · {masked.count} sensitive fields</summary>
          <pre>{masked.value}</pre>
        </details>
      ) : (
        <span>Enter valid JSON up to 2 MiB.</span>
      )}
    </div>
  );
}
export function confirmWrite(method, target, path, body) {
  return (
    !!preview(body) &&
    window.confirm(
      method +
        " " +
        target +
        path +
        "\nThis request can change data. Send the original JSON once?",
    )
  );
}
