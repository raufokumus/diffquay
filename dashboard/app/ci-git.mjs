import { compareRows } from "./ci-report.mjs";

export function groupKey(r) {
  return JSON.stringify([r.git?.repo ?? "", r.suite]);
}
export function recommendedBase(run, older) {
  const g = run.git;
  if (!g) return older[0];
  const eligible = older.filter(
    (r) => groupKey(r) === groupKey(run) && r.git?.event === "push",
  );
  if (g.event === "pull_request") {
    if (!g.pr) return undefined;
    const target = eligible.filter((r) => r.git.branch === g.base);
    return target.find((r) => r.git.sha === g.baseSha) ?? target[0];
  }
  return eligible.find((r) => r.git.branch === g.branch);
}
export function pullRequests(runs) {
  const seen = new Set();
  return runs.flatMap((run, i) => {
    const g = run.git;
    if (!g?.pr || seen.has(g.pr)) return [];
    seen.add(g.pr);
    const prior = recommendedBase(run, runs.slice(i + 1));
    const rows = prior ? compareRows(run.results, prior.results) : [];
    return [
      {
        run,
        prior,
        regressions: rows.filter((r) => r.trend === "Regression").length,
        recovered: rows.filter((r) => r.trend === "Recovered").length,
      },
    ];
  });
}
