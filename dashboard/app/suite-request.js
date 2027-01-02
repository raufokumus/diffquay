export async function request(action, params = {}) {
  const response = await fetch("/api/suites", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...params }),
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error);
  return data;
}
