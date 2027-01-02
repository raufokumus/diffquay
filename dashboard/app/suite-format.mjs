import { serialize, parseUnique } from "./policy.mjs";
import { profileNameOK, ruleError } from "./rules.mjs";
export const maxBytes = 1024 * 1024;
function check(ok) {
  if (!ok)
    throw Error(
      "Invalid DiffQuay suite. Check version, GET paths, response shapes and rules.",
    );
}
function fields(obj, keys) {
  check(
    obj &&
      typeof obj === "object" &&
      !Array.isArray(obj) &&
      Object.keys(obj).every((k) => keys.includes(k)),
  );
}
function shape(v, depth = 0) {
  check(depth <= 64);
  if (v === null) return null;
  if (Array.isArray(v)) return v.map((x) => shape(x, depth + 1));
  if (typeof v === "object")
    return Object.fromEntries(
      Object.entries(v).map(([k, x]) => [k, shape(x, depth + 1)]),
    );
  if (typeof v === "string") return "";
  if (typeof v === "boolean") return false;
  check(Number.isFinite(v));
  return 0;
}
// Keep portable paths within the recorder's masking policy (privacy.go).
const sensitive =
  /pass(word|phrase|wd)|secret|token|authorization|cookie|api[-_]?key|credit[-_]?card|card[-_]?number|cvv|ssn|private[-_]?key|e[-_]?mail|phone|iban|session[-_]?id/i;
const literal =
  /[^/ @]+@[^/ @]+|bearer +[^ ]+|eyJ[\w-]+\.[\w-]+\.[\w-]+|[0-9]{13,19}|[\w-]{32,}/i;
export function normalizeRecording(row) {
  fields(row, ["uri", "method", "status", "shape"]);
  const { uri, status, method } = row;
  check(
    method === "GET" &&
      Number.isInteger(status) &&
      status >= 200 &&
      status <= 599,
  );
  check(
    typeof uri === "string" &&
      uri.isWellFormed() &&
      uri.length <= 4096 &&
      uri.startsWith("/") &&
      !uri.startsWith("//") &&
      !/[?#\\\s\x00-\x1f\x7f]/u.test(uri),
  );
  let hide = false;
  for (const part of uri.split("/")) {
    let decoded;
    try {
      decoded = decodeURIComponent(part);
    } catch {
      check(false);
    }
    check(
      !hide &&
        !literal.test(decoded) &&
        decoded !== "." &&
        decoded !== ".." &&
        !/[/?#\\=\x00-\x1f\x7f]|\[redacted\]/i.test(decoded),
    );
    hide = sensitive.test(decoded);
  }
  return {
    uri,
    status,
    method,
    ...(Object.hasOwn(row, "shape") ? { shape: shape(row.shape) } : {}),
  };
}
export function portableSuite(data) {
  fields(data, [
    "version",
    "kind",
    "name",
    "rules",
    "requests",
    ...(data?.version === 2 ? ["policy"] : []),
  ]);
  const { version, kind, name, rules, requests } = data;
  check(
    (version === 1 || version === 2) &&
      kind === "diffquay.suite" &&
      profileNameOK(name) &&
      !ruleError(rules) &&
      Array.isArray(requests) &&
      requests.length > 0 &&
      requests.length <= 20,
  );
  const clean = {
    version,
    kind,
    name: name.trim(),
    rules,
    requests: requests.map(normalizeRecording),
  };
  if (version === 2) {
    fields(data.policy, ["name", "revision", "doc", "mapping"]);
    const { name, revision, doc, mapping } = data.policy;
    check(
      profileNameOK(name) &&
        name.trim() === name &&
        Number.isSafeInteger(revision) &&
        revision > 0 &&
        revision <= 2147483647,
    );
    serialize(doc);
    check(
      Array.isArray(mapping) &&
        mapping.length === requests.length &&
        mapping.every(
          (k) =>
            typeof k === "string" &&
            (k === "" || Object.hasOwn(doc.endpoints, k)),
        ),
    );
    clean.policy = { name, revision, doc, mapping };
  }
  if (new TextEncoder().encode(JSON.stringify(clean)).length > maxBytes)
    throw Error("Suite exceeds 1 MiB.");
  return clean;
}
export function parseSuite(text) {
  if (
    typeof text !== "string" ||
    new TextEncoder().encode(text).length > maxBytes
  )
    throw Error("Expected a JSON file up to 1 MiB.");
  let data;
  try {
    data = parseUnique(text);
  } catch {
    throw Error("Cannot parse suite JSON.");
  }
  return portableSuite(data);
}
