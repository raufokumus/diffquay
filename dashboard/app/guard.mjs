export function guard(req, max = 0) {
  const h = req.headers,
    host = h.get("host"),
    origin = h.get("origin"),
    site = h.get("sec-fetch-site");
  if (
    !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host || "") ||
    (origin && origin !== "http://" + host) ||
    (site && site !== "same-origin" && site !== "none")
  )
    return Response.json({ error: "Local requests only." }, { status: 403 });
  if (req.method === "GET") return null;
  if (
    req.method !== "POST" ||
    origin !== "http://" + host ||
    h.get("content-type")?.split(";")[0] !== "application/json"
  )
    return Response.json(
      { error: "Expected a local JSON request." },
      { status: 403 },
    );
  const n = h.get("content-length");
  if (!n || !/^\d+$/.test(n) || Number(n) > max)
    return Response.json({ error: "Invalid request size." }, { status: 413 });
  return null;
}
export function localOrigin(value) {
  return (
    typeof value === "string" &&
    /^http:\/\/(localhost|127\.0\.0\.1):[1-9]\d{0,4}$/.test(value) &&
    Number(value.split(":").at(-1)) <= 65535
  );
}
