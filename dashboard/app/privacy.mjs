const keyPattern =
  /(pass(word|phrase|wd)|secret|token|authorization|cookie|api[-_]?key|credit[-_]?card|card[-_]?number|cvv|ssn|private[-_]?key|e[-_]?mail|phone|iban|session[-_]?id)/i;
const pattern =
  /[^\s/@]+@[^\s/@]+|bearer\s+\S+|eyJ[\w-]+\.[\w-]+\.[\w-]+|\d{13,19}|[\w-]{32,}/i;
export function scrub(text) {
  if (String(text).length > 2048) return "[redacted]";
  return String(text).replace(
    /[^\s/@]+@[^\s/@]+|bearer\s+\S+|eyJ[\w-]+\.[\w-]+\.[\w-]+|\d{13,19}|[\w-]{32,}/gi,
    "[redacted]",
  );
}
export function redactPath(path) {
  let hide = false;
  return path
    .split("/")
    .map((s) => {
      let decoded = s;
      try {
        decoded = decodeURIComponent(s);
      } catch {}
      const redact =
        hide ||
        decoded.length > 512 ||
        pattern.test(decoded) ||
        /[=?#]/.test(decoded);
      hide = keyPattern.test(decoded);
      return redact ? "[redacted]" : s;
    })
    .join("/");
}
export function preview(raw) {
  let count = 0;
  function mask(v) {
    if (Array.isArray(v)) return v.map(mask);
    if (v && typeof v === "object")
      return Object.fromEntries(
        Object.entries(v).map(([k, x]) => {
          if (k.length > 512 || keyPattern.test(k) || pattern.test(k)) {
            count++;
            return [k.length > 512 ? "[redacted]" : scrub(k), "[redacted]"];
          }
          return [k, mask(x)];
        }),
      );
    if (String(v).length > 512 || pattern.test(String(v))) {
      count++;
      return "[redacted]";
    }
    return v === null ? null : typeof v;
  }
  try {
    const value = mask(JSON.parse(raw));
    return { count, value: JSON.stringify(value, null, 2) };
  } catch {
    return null;
  }
}
