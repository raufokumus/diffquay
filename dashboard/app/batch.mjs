export function classify(response) {
  if (response.Issues.length) return "Mismatch";
  return response.Checked ? "Match" : "Unverified";
}
export function summarize(rows) {
  const counts = {
    Match: 0,
    Mismatch: 0,
    Unverified: 0,
    Skipped: 0,
    Error: 0,
    Pending: 0,
    Running: 0,
    Cancelled: 0,
  };
  for (const row of rows) counts[row.state]++;
  const checked = counts.Match + counts.Mismatch;
  const percent = (n, d) => (d ? Math.round((1000 * n) / d) / 10 : null);
  return {
    counts,
    checked,
    score: percent(counts.Match, checked),
    coverage: percent(checked, rows.length),
  };
}
export function plan(operations, values) {
  return operations.map((op) => {
    const params = values[op.Path] || {};
    const missing = op.Params.filter(
      (k) => !Object.hasOwn(params, k) || !params[k].trim(),
    );
    const reason =
      op.Method !== "GET"
        ? "Only GET is supported"
        : missing.length
          ? "Missing path value: " + missing.join(", ")
          : "";
    return { op, params, reason, state: reason ? "Skipped" : "Pending" };
  });
}
export async function execute(rows, probe, update, stopped) {
  const result = rows.slice();
  for (const [i, row] of rows.entries()) {
    if (row.state !== "Pending") continue;
    if (stopped()) {
      for (let j = i; j < rows.length; j++)
        if (result[j].state === "Pending")
          result[j] = { ...result[j], state: "Cancelled" };
      break;
    }
    result[i] = { ...row, state: "Running" };
    update(result.slice());
    try {
      const response = await probe(row);
      result[i] = { ...row, response, state: classify(response) };
    } catch (err) {
      result[i] = { ...row, state: "Error", reason: err.message };
    }
    update(result.slice());
  }
  update(result);
  return result;
}
