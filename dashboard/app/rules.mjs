export const defaults = { strict: false, ignore: [] };
export function ruleError(r) {
  if (
    !r ||
    typeof r !== "object" ||
    Array.isArray(r) ||
    Object.keys(r).some((k) => k !== "strict" && k !== "ignore") ||
    typeof r.strict !== "boolean" ||
    !Array.isArray(r.ignore)
  )
    return "Invalid replay rules.";
  if (r.ignore.length > 32) return "Use at most 32 excluded paths.";
  for (const [i, path] of r.ignore.entries()) {
    if (
      typeof path !== "string" ||
      !path.startsWith("/") ||
      /~(?![01])|[\u0000-\u001f]/u.test(path) ||
      path.length > 256 ||
      !path.isWellFormed()
    )
      return (
        "Path " +
        (i + 1) +
        " must start with / and use valid JSON Pointer escapes (max 256 characters)."
      );
  }
  return "";
}
export function ruleArgs(r) {
  return [
    ...(r.strict ? ["--strict"] : []),
    ...new Set(r.ignore.map((s) => "--ignore=" + s)),
  ];
}
