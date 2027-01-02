// Keep imported summaries on this browser origin, separate from local replay history.
export async function reports(action = "list", value) {
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open("diffquay-ci", 1);
    req.onupgradeneeded = () =>
      req.result.createObjectStore("reports", {
        keyPath: "id",
        autoIncrement: true,
      });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(
        "reports",
        action === "list" ? "readonly" : "readwrite",
      );
      const store = tx.objectStore("reports");
      let message = "";
      if (action === "delete") store.delete(value);
      if (action === "add") {
        const check = store.getAll();
        check.onsuccess = () => {
          if (check.result.length >= 100)
            message =
              "Library full. Remove one of the 100 reports before importing.";
          else if (
            check.result.some(
              (r) =>
                r.suite === value.suite &&
                r.time === value.time &&
                r.github === value.github &&
                JSON.stringify(r.results) === JSON.stringify(value.results) &&
                r.policy === value.policy,
            )
          )
            message = "This report is already saved.";
          else store.add(value);
          const list = store.getAll();
          tx.oncomplete = () =>
            message ? reject(Error(message)) : resolve(list.result);
        };
      } else {
        const list = store.getAll();
        tx.oncomplete = () => resolve(list.result);
      }
      tx.onabort = () => reject(Error("Cannot update browser storage."));
    });
  } finally {
    db.close();
  }
}
