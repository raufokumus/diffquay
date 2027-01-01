import { useRef, useState } from "react";
import { Library, BookmarkPlus, X, Trash2, Download } from "lucide-react";
async function request(action, options = {}) {
  const response = await fetch("/api/library", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...options }),
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error || "Library unavailable.");
  return data;
}
export default function Contracts({ doc, busy, onOpen }) {
  const dialog = useRef();
  const [list, set] = useState({ items: [] }),
    [page, pageTo] = useState(0),
    [text, search] = useState(""),
    [term, filter] = useState(""),
    [pending, wait] = useState(false),
    [message, notice] = useState(""),
    [error, fail] = useState("");
  async function act(fn) {
    wait(true);
    fail("");
    notice("");
    try {
      await fn();
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  async function refresh(p = 0, q = term) {
    const data = await request("list", { page: p, filter: q });
    if (!data.items.length && p > 0) return refresh(p - 1, q);
    set(data);
    pageTo(p);
    filter(q);
  }
  function open() {
    search("");
    dialog.current.showModal();
    act(() => refresh(0, ""));
  }
  function save() {
    if (
      !window.confirm(
        "Save the complete contract as plain text in local SQLite? Remove real credentials and sensitive examples first.",
      )
    )
      return;
    act(async () => {
      const d = await request("save", { spec: doc.spec, confirm: true });
      notice((d.duplicate ? "Already saved" : "Saved") + " · #" + d.id);
    });
  }
  function remove(item) {
    if (
      window.confirm(
        "Remove revision #" +
          item.id +
          " of " +
          item.title +
          "? Test history will stay available.",
      )
    )
      act(async () => {
        await request("remove", { id: item.id, confirm: true });
        await refresh(page);
      });
  }
  function read(item, download) {
    act(async () => {
      const { spec } = await request("open", { id: item.id });
      let name = "contract-" + item.id + ".yaml";
      try {
        JSON.parse(spec);
        name = "contract-" + item.id + ".json";
      } catch {}
      const file = new File([spec], name, { type: "text/plain" });
      if (download) {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(file);
        a.download = name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      } else {
        dialog.current.close();
        onOpen(file);
      }
    });
  }
  return (
    <>
      <button disabled={busy || pending} onClick={open}>
        <Library />
        Library
      </button>
      {doc && (
        <button disabled={busy || pending} onClick={save}>
          <BookmarkPlus />
          Save to library
        </button>
      )}
      {message && <span role="status">{message}</span>}
      {error && !dialog.current?.open && <span role="alert">{error}</span>}
      <dialog className="library" ref={dialog} onClose={() => fail("")}>
        <section>
          <h2>Contract library</h2>
          <div className="grow" />
          <button
            aria-label="Close library"
            onClick={() => dialog.current.close()}
          >
            <X />
          </button>
        </section>
        <p>
          Saved locally in SQLite. Each changed file becomes a separate
          revision.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            act(() => refresh(0, text.trim()));
          }}
        >
          <input
            aria-label="Search library"
            placeholder="Title or version"
            maxLength={128}
            value={text}
            onChange={(e) => search(e.target.value)}
          />
          <button disabled={pending}>Search</button>
        </form>
        {error && <p role="alert">{error}</p>}
        {pending ? (
          <p>Working…</p>
        ) : list.items.length === 0 ? (
          <p>
            {term
              ? "No matching contracts."
              : "Open a contract and choose Save to library."}
          </p>
        ) : (
          list.items.map((item) => (
            <section className="revision" key={item.id}>
              <div>
                <strong>
                  {item.title} · v{item.version}
                </strong>
                <span>
                  #{item.id} · {item.operations}{" "}
                  {item.operations === 1 ? "operation" : "operations"} ·{" "}
                  {item.created} UTC
                </span>
                <code>{item.revision}</code>
              </div>
              <button onClick={() => read(item, false)}>Open</button>
              <button
                aria-label={"Download revision " + item.id}
                onClick={() => read(item, true)}
              >
                <Download />
              </button>
              <button
                aria-label={"Remove revision " + item.id}
                onClick={() => remove(item)}
              >
                <Trash2 />
              </button>
            </section>
          ))
        )}
        {(page > 0 || list.more) && (
          <section>
            <button
              disabled={pending || !page}
              onClick={() => act(() => refresh(page - 1))}
            >
              Previous
            </button>
            <span>Page {page + 1}</span>
            <button
              disabled={pending || !list.more}
              onClick={() => act(() => refresh(page + 1))}
            >
              Next
            </button>
          </section>
        )}
      </dialog>
    </>
  );
}
