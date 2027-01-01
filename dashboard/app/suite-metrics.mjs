export const validLimit = (n) =>
  n === null || (Number.isInteger(n) && n >= 1 && n <= 60000);
export const timed = (r) =>
  r.state !== "Error" && Number.isFinite(r.ms) && r.ms >= 0;
export const slow = (r) => timed(r) && r.limit != null && r.ms > r.limit;
export const outcome = (r) =>
  r.state === "Passed" && slow(r) ? "Slow" : r.state;
const round = (n) => Math.round(n * 10) / 10;

export function metrics(run) {
  const rows = run.results,
    times = rows
      .filter(timed)
      .map((r) => r.ms)
      .sort((a, b) => a - b);
  const passed = rows.filter((r) => outcome(r) === "Passed").length;
  return {
    id: run.id,
    limit: rows[0]?.limit ?? null,
    passed,
    total: rows.length,
    slow: rows.filter(slow).length,
    rate: rows.length ? round((100 * passed) / rows.length) : null,
    mean: times.length
      ? round(times.reduce((sum, n) => sum + n, 0) / times.length)
      : null,
    p95: times.length ? times[Math.ceil(0.95 * times.length) - 1] : null,
  };
}

export const series = [
  ["rate", "Pass rate", "%"],
  ["mean", "Mean latency", " ms"],
  ["p95", "P95 latency", " ms"],
];
export const value = (n, unit) => (n == null ? "—" : n + unit);
export function difference(current, prior, key) {
  if (current[key] == null || prior?.[key] == null) return "—";
  const delta = round(current[key] - prior[key]);
  return (delta > 0 ? "+" : "") + delta + (key === "rate" ? " pp" : " ms");
}

export function plot(points, key) {
  const top =
    key === "rate" ? 100 : Math.max(1, ...points.map((p) => p[key] ?? 0));
  return points.map((p, i) => ({
    id: p.id,
    n: p[key],
    x: points.length === 1 ? 140 : 6 + (i * 268) / (points.length - 1),
    y: p[key] == null ? null : 65 - (p[key] * 58) / top,
  }));
}
