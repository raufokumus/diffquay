import { ruleError } from "./rules.mjs";

export const maxBytes = 1 << 20;
export const initial = {
  version: 1,
  defaults: { strict: false, maxChanges: 0, ignore: [] },
  endpoints: {},
};

function fields(obj, allowed) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj))
    throw Error("Expected a policy object.");
  if (allowed)
    for (const key of Object.keys(obj))
      if (!allowed.includes(key)) throw Error("Unknown field: " + key);
}

export function validPath(name) {
  return (
    name.endsWith(".json") &&
    name.isWellFormed() &&
    !/[\\*?\u0000-\u001f]/.test(name) &&
    name.split("/").every((part) => part && part !== "." && part !== "..")
  );
}
function validateRules(r, name) {
  fields(r, ["strict", "ignore", "maxChanges"]);
  const { strict = false, ignore = [], maxChanges = 0 } = r;
  const error = ruleError({ strict, ignore });
  if (error) throw Error(name + ": " + error);
  if (
    !Number.isInteger(maxChanges) ||
    maxChanges < 0 ||
    maxChanges > 2147483647
  )
    throw Error(name + ": use a change limit from 0 to 2147483647.");
}
function size(text) {
  if (new TextEncoder().encode(text).length > maxBytes)
    throw Error("Policy exceeds 1 MiB.");
}
export function serialize(doc) {
  fields(doc, ["version", "defaults", "endpoints"]);
  if (doc.version !== 1) throw Error("Expected policy version 1.");
  if ("defaults" in doc) validateRules(doc.defaults, "Defaults");
  fields(doc.endpoints);
  for (const [name, r] of Object.entries(doc.endpoints)) {
    if (!validPath(name))
      throw Error("Use a relative snapshot path such as orders/list.json.");
    validateRules(r, name);
  }
  const text = JSON.stringify(doc, null, 2);
  size(text);
  return text;
}

export function parseUnique(text, integers = false) {
  size(text);
  let doc;
  try {
    doc = JSON.parse(text);
  } catch {
    throw Error("Invalid JSON file.");
  }
  // JSON.parse accepts duplicate keys and normalizes 1.0 to 1. Check the original tokens too.
  const stack = [];
  for (const match of text.matchAll(
    /"(?:[^"\\]|\\.)*"|[{}]|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g,
  )) {
    const token = match[0];
    if (token === "{") {
      stack.push(new Set());
      continue;
    }
    if (token === "}") {
      stack.pop();
      continue;
    }
    if (token.startsWith('"')) {
      if (/^\s*:/.test(text.slice(match.index + token.length))) {
        const key = JSON.parse(token),
          seen = stack.at(-1);
        if (seen.has(key)) throw Error("Duplicate key: " + key);
        seen.add(key);
      }
      continue;
    }
    if (integers && !/^\d+$/.test(token))
      throw Error("Use unsigned integer literals for version and limits.");
  }
  return doc;
}
export function parsePolicy(text) {
  const doc = parseUnique(text, true);
  serialize(doc);
  return doc;
}
