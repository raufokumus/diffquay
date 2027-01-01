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

export function profileNameOK(name) {
  return (
    typeof name === "string" &&
    !!name.trim() &&
    name.length <= 64 &&
    name.isWellFormed() &&
    !/[\u0000-\u001f\u007f]/.test(name)
  );
}

export function portableProfile(name, rules) {
  if (!profileNameOK(name))
    throw Error("Use a profile name of 1–64 characters.");
  const problem = ruleError(rules);
  if (problem) throw Error(problem);
  return {
    version: 1,
    name: name.trim(),
    rules: { strict: rules.strict, ignore: [...new Set(rules.ignore)] },
  };
}

export function importProfile(text) {
  if (new TextEncoder().encode(text).length > 65536)
    throw Error("Profile exceeds 64 KiB.");
  let doc;
  try {
    doc = JSON.parse(text);
  } catch {
    throw Error("Choose a valid JSON file.");
  }
  if (doc?.version !== 1 || Object.keys(doc).length !== 3)
    throw Error(
      "Expected a DiffQuay v1 profile with only version, name and rules.",
    );
  return portableProfile(doc.name, doc.rules);
}

// Consume one path segment. Only array indices expand a wildcard.
export function nextPaths(paths, key, array) {
  const encoded = key.replaceAll("~", "~0").replaceAll("/", "~1");
  const next = [];
  for (const path of paths) {
    const end = path.indexOf("/", 1);
    const part = path.slice(1, end < 0 ? undefined : end);
    if (part !== encoded && !(array && part === "*")) continue;
    if (end < 0) return null;
    next.push(path.slice(end));
  }
  return next;
}
