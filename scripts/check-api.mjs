// Run against a local Worker so route matching and middleware are exercised together.
import assert from "node:assert/strict";

const port = Number(process.argv[2] ?? 4173);
const origin = new URL(`http://localhost:${port}`).origin;
const email = process.env.QA_EMAIL;
const password = process.env.QA_PASSWORD;
assert(email && password, "Set QA_EMAIL and QA_PASSWORD for the local D1 user");

async function request(path, status, init = {}) {
  const response = await fetch(origin + path, { redirect: "error", ...init });
  assert.equal(
    response.status,
    status,
    `${init.method ?? "GET"} ${path} returned ${response.status}`,
  );
  return response;
}

assert.deepEqual(await (await request("/api/health", 200)).json(), { ok: true });
for (const path of ["/api/user", "/api/settings", "/api/notes"]) {
  const response = await request(path, 401, { headers: { "X-Test-User-Id": "test-user" } });
  assert.deepEqual(await response.json(), { error: "Unauthorized" });
}

const signIn = await request("/api/auth/sign-in/email", 200, {
  method: "POST",
  headers: { "Content-Type": "application/json", Origin: origin },
  body: JSON.stringify({ email, password }),
});
const { user } = await signIn.json();
const cookie = signIn.headers
  .getSetCookie()
  .map((value) => value.split(";")[0])
  .join("; ");
const headers = { Cookie: cookie, Origin: origin, "Content-Type": "application/json" };
try {
  const identity = await request("/api/user", 200, { headers });
  assert.deepEqual(await identity.json(), { sub: user.id, email });
  const before = await (await request("/api/settings", 200, { headers })).json();
  assert.ok(before.settings);
  await request("/api/settings", 400, { method: "PUT", headers, body: '{"theme":"invalid"}' });
  await request("/api/settings", 415, {
    method: "PUT",
    headers: { ...headers, "Content-Type": "text/plain" },
    body: "{}",
  });
  assert.deepEqual(await (await request("/api/settings", 200, { headers })).json(), before);
  const notes = await request("/api/notes", 200, { headers });
  assert.ok(Array.isArray((await notes.json()).notes));
} finally {
  await request("/api/auth/sign-out", 200, { method: "POST", headers, body: "{}" });
}
await request("/api/user", 401, { headers });
console.log("Local API checks passed");
