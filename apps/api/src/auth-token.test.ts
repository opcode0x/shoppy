import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const directory = mkdtempSync(join(tmpdir(), "shoppy-auth-test-"));
const freePort = await new Promise<number>((resolve, reject) => {
  const server = createServer();
  server.once("error", reject);
  server.listen(0, "127.0.0.1", () => {
    const address = server.address();
    if (!address || typeof address === "string") { reject(new Error("No test port")); return; }
    server.close(() => resolve(address.port));
  });
});
const baseURL = `http://127.0.0.1:${freePort}`;
process.env.DATABASE_PATH = join(directory, "test.sqlite");
process.env.BETTER_AUTH_URL = baseURL;
process.env.BETTER_AUTH_TRUSTED_ORIGINS = baseURL;
process.env.BETTER_AUTH_SECRET = "shoppy-integration-test-secret-at-least-32-characters";
const migration = spawnSync(process.execPath, ["--env-file=.env", "../../node_modules/auth/dist/index.mjs", "migrate", "--config", "./src/auth.ts", "-y"], { cwd: process.cwd(), env: process.env, encoding: "utf8" });
assert.equal(migration.status, 0, migration.stderr || migration.stdout);
const { app } = await import("./app.js");
const { sqlite } = await import("./db.js");
const { addUser } = await import("./users.js");
const server = app.listen(freePort, "127.0.0.1");
const request = (path: string, init: RequestInit = {}) => fetch(`${baseURL}${path}`, { ...init, headers: { "Content-Type": "application/json", Origin: baseURL, "cf-connecting-ip": "127.0.0.1", ...init.headers } });
const json = (body: unknown) => JSON.stringify(body);
let signInSequence = 1;
async function createUserAndSignIn(name: string, email: string, password: string) {
  await addUser(name, email, password);
  const response = await request("/api/auth/sign-in/email", { method: "POST", headers: { "cf-connecting-ip": `127.0.0.${++signInSequence}` }, body: json({ email, password }) });
  assert.equal(response.status, 200, await response.text().catch(() => ""));
  const cookie = response.headers.getSetCookie().map((header) => header.split(";")[0]).join("; ");
  assert.ok(cookie.includes("session_token"));
  return cookie;
}

test("public signup is disabled while locally created accounts can sign in", async () => {
  const signup = await request("/api/auth/sign-up/email", { method: "POST", body: json({ name: "No", email: "no@example.test", password: "a-strong-test-password" }) });
  assert.equal(signup.status, 403);
  const cookie = await createUserAndSignIn("CLI User", "cli@example.test", "a-strong-test-password");
  const lists = await request("/api/lists", { headers: { Cookie: cookie } });
  assert.equal(lists.status, 200);
});

test("a personal API token works for REST and MCP, then stops after revocation", async () => {
  const cookie = await createUserAndSignIn("Token Tester", "tokens@example.test", "a-strong-test-password");
  const create = await request("/api/auth/api-key/create", { method: "POST", headers: { Cookie: cookie }, body: json({ name: "Test MCP", expiresIn: 60 * 60 * 24 * 30 }) });
  const createBody = await create.text();
  assert.equal(create.status, 200, createBody);
  const created = JSON.parse(createBody) as { id: string; key: string };
  assert.ok(created.key.startsWith("shoppy_"));
  const list = await request("/api/auth/api-key/list", { headers: { Cookie: cookie } });
  assert.equal(list.status, 200);
  const listed = await list.json() as { apiKeys: Array<{ id: string; name: string; key?: string }> };
  assert.equal(listed.apiKeys[0]?.id, created.id);
  assert.equal(listed.apiKeys[0]?.name, "Test MCP");
  assert.equal(listed.apiKeys[0]?.key, undefined);
  const otherCookie = await createUserAndSignIn("Other User", "other@example.test", "another-strong-password");
  const otherList = await request("/api/auth/api-key/list", { headers: { Cookie: otherCookie } });
  assert.deepEqual((await otherList.json() as { apiKeys: unknown[] }).apiKeys, []);
  const otherDelete = await request("/api/auth/api-key/delete", { method: "POST", headers: { Cookie: otherCookie }, body: json({ keyId: created.id }) });
  assert.notEqual(otherDelete.status, 200);
  const rest = await request("/api/lists", { headers: { Authorization: `Bearer ${created.key}` } });
  assert.equal(rest.status, 200);
  assert.deepEqual(await rest.json(), []);
  const headerRest = await request("/api/lists", { headers: { "x-api-key": created.key } });
  assert.equal(headerRest.status, 200);
  const mcp = await request("/mcp", { method: "POST", headers: { Authorization: `Bearer ${created.key}`, Accept: "application/json, text/event-stream" }, body: json({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "test", version: "1" } } }) });
  assert.equal(mcp.status, 200);
  const noSession = await request("/api/auth/get-session", { headers: { "x-api-key": created.key } });
  assert.equal(await noSession.json(), null);
  const revoke = await request("/api/auth/api-key/delete", { method: "POST", headers: { Cookie: cookie }, body: json({ keyId: created.id }) });
  assert.equal(revoke.status, 200);
  const denied = await request("/api/lists", { headers: { Authorization: `Bearer ${created.key}` } });
  assert.equal(denied.status, 401);
  const createList = await request("/api/lists", { method: "POST", headers: { Cookie: cookie }, body: json({ name: "Shared test" }) });
  assert.equal(createList.status, 201);
  const sharedList = await createList.json() as { id: string };
  const invite = await request(`/api/lists/${sharedList.id}/invitations`, { method: "POST", headers: { Cookie: cookie }, body: json({ email: "OTHER@EXAMPLE.TEST" }) });
  assert.equal(invite.status, 201);
  const otherBefore = await request("/api/lists", { headers: { Cookie: otherCookie } });
  assert.deepEqual(await otherBefore.json(), []);
  const inbox = await request("/api/invitations", { headers: { Cookie: otherCookie } });
  const pending = await inbox.json() as Array<{ id: string }>;
  assert.equal(pending.length, 1);
  const join = await request(`/api/invitations/${pending[0].id}/accept`, { method: "POST", headers: { Cookie: otherCookie } });
  assert.equal((await join.json() as { role: string }).role, "member");
  const forbiddenRename = await request(`/api/lists/${sharedList.id}`, { method: "PATCH", headers: { Cookie: otherCookie }, body: json({ name: "Nope" }) });
  assert.equal(forbiddenRename.status, 403);
  const addSharedItem = await request(`/api/lists/${sharedList.id}/items`, { method: "POST", headers: { Cookie: otherCookie }, body: json({ name: "Bread" }) });
  assert.equal(addSharedItem.status, 201);
  const ownerItems = await request(`/api/lists/${sharedList.id}/items`, { headers: { Cookie: cookie } });
  assert.equal((await ownerItems.json() as unknown[]).length, 1);
  const otherSession = await request("/api/auth/get-session", { headers: { Cookie: otherCookie } });
  const otherId = (await otherSession.json() as { user: { id: string } }).user.id;
  const remove = await request(`/api/lists/${sharedList.id}/members/${otherId}`, { method: "DELETE", headers: { Cookie: cookie } });
  assert.equal(remove.status, 204);
  const blocked = await request(`/api/lists/${sharedList.id}/items`, { headers: { Cookie: otherCookie } });
  assert.equal(blocked.status, 404);
});

test("the change stream requires authentication and delivers list changes", async () => {
  const denied = await request("/api/events");
  assert.equal(denied.status, 401);
  const cookie = await createUserAndSignIn("Live User", "live@example.test", "a-strong-test-password");
  const controller = new AbortController();
  try {
    const stream = await request("/api/events", { headers: { Cookie: cookie }, signal: controller.signal });
    assert.equal(stream.status, 200);
    assert.match(stream.headers.get("content-type") ?? "", /text\/event-stream/);
    const reader = stream.body!.getReader();
    await reader.read(); // Initial connected comment.
    const response = await request("/api/lists", { method: "POST", headers: { Cookie: cookie }, body: json({ name: "Live groceries" }) });
    assert.equal(response.status, 201);
    const list = await response.json() as { id: string };
    const event = await Promise.race([
      reader.read(),
      new Promise<never>((_resolve, reject) => setTimeout(() => reject(new Error("No live change received")), 2000)),
    ]);
    assert.match(Buffer.from(event.value ?? []).toString(), new RegExp(list.id));
  } finally { controller.abort(); }
});

test.after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  sqlite.close();
  rmSync(directory, { recursive: true, force: true });
});
