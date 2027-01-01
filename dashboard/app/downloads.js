import { useState } from "react";
import { Download } from "lucide-react";
export default function Downloads({ id, suite = false, baseline }) {
  const [working, set] = useState(""),
    [error, fail] = useState("");
  async function download(format) {
    set(format);
    fail("");
    try {
      const res = await fetch("/api/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, format, suite, baseline }),
      });
      if (!res.ok)
        throw Error(
          res.status === 502
            ? "Cannot generate PDF. Check DIFFQUAY_BROWSER or use HTML."
            : "Cannot export this run. Refresh history and retry.",
        );
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download =
        (suite ? "diffquay-suite-" : "diffquay-run-") + id + "." + format;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (e) {
      fail(e.message);
    } finally {
      set("");
    }
  }
  return (
    <section className="exports">
      <span>Export run #{id}</span>
      {["html", "pdf"].map((f) => (
        <button key={f} disabled={!!working} onClick={() => download(f)}>
          <Download />
          {working === f ? "Preparing…" : f.toUpperCase()}
        </button>
      ))}
      {error && <span role="alert">{error}</span>}
    </section>
  );
}
