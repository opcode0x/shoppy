import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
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
const { prepareDatabase } = await import("./db.js");
await prepareDatabase();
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

test("MCP advertises OAuth discovery and challenges unauthenticated clients", async () => {
  const resource = await request("/.well-known/oauth-protected-resource");
  assert.equal(resource.status, 200);
  const resourceMetadata = await resource.json() as { resource: string; authorization_servers: string[] };
  assert.equal(resourceMetadata.resource, `${baseURL}/mcp`);
  assert.ok(resourceMetadata.authorization_servers.length > 0);
  const discovery = await request("/api/auth/.well-known/oauth-authorization-server");
  assert.equal(discovery.status, 200);
  const metadata = await discovery.json() as { authorization_endpoint: string; token_endpoint: string; registration_endpoint: string; code_challenge_methods_supported: string[] };
  assert.ok(metadata.authorization_endpoint.endsWith("/oauth2/authorize"));
  assert.ok(metadata.token_endpoint.endsWith("/oauth2/token"));
  assert.ok(metadata.registration_endpoint.endsWith("/oauth2/register"));
  assert.ok(metadata.code_challenge_methods_supported.includes("S256"));
  const denied = await request("/mcp", { method: "POST", body: json({ jsonrpc: "2.0", id: 1, method: "tools/list" }) });
  assert.equal(denied.status, 401);
  assert.match(denied.headers.get("www-authenticate") ?? "", /oauth-protected-resource/);
});

test("OAuth authorization code grants an MCP token for the signed-in Shoppy user", async () => {
  const mcpResult = async (response: Response) => {
    const body = await response.text();
    const data = response.headers.get("content-type")?.includes("text/event-stream")
      ? body.split("\n").filter((line) => line.startsWith("data: ")).at(-1)?.slice(6)
      : body;
    return JSON.parse(data ?? "null") as { result: { content: Array<{ text: string }> } };
  };
  const cookie = await createUserAndSignIn("OAuth Tester", "oauth@example.test", "a-strong-test-password");
  const createClient = await request("/api/auth/oauth2/register", {
    method: "POST",
    body: json({
      client_name: "Gemini-style MCP test",
      redirect_uris: ["https://client.example.test/callback"],
      token_endpoint_auth_method: "client_secret_post",
      grant_types: ["authorization_code", "refresh_token"],
      scope: "mcp:tools offline_access",
    }),
  });
  assert.equal(createClient.status, 201, await createClient.clone().text());
  const client = await createClient.json() as { client_id: string; client_secret: string };
  assert.ok(client.client_secret);
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const authorization = new URL(`${baseURL}/api/auth/oauth2/authorize`);
  authorization.search = new URLSearchParams({
    response_type: "code", client_id: client.client_id,
    redirect_uri: "https://client.example.test/callback", scope: "mcp:tools offline_access",
    state: "test-state", code_challenge: challenge, code_challenge_method: "S256",
    resource: `${baseURL}/mcp`,
  }).toString();
  const loginRedirect = await fetch(authorization, { redirect: "manual" });
  assert.equal(loginRedirect.status, 200);
  const loginResult = await loginRedirect.json() as { url?: string; redirect_uri?: string };
  const loginUrl = new URL(loginResult.url ?? loginResult.redirect_uri!, baseURL);
  assert.equal(loginUrl.pathname, "/oauth/sign-in");
  const loginPage = await request(loginUrl.pathname + loginUrl.search);
  assert.equal(loginPage.status, 200);
  const login = await request("/api/auth/sign-in/email", {
    method: "POST", body: json({ email: "oauth@example.test", password: "a-strong-test-password", oauth_query: loginUrl.search.slice(1) }),
  });
  assert.equal(login.status, 200, await login.clone().text());
  const loginContinuation = await login.json() as { url?: string; redirect_uri?: string };
  assert.ok(loginContinuation.url || loginContinuation.redirect_uri, JSON.stringify(loginContinuation));
  const consentRedirect = await fetch(authorization, { headers: { Cookie: cookie }, redirect: "manual" });
  assert.equal(consentRedirect.status, 200, await consentRedirect.clone().text());
  const authorizeResult = await consentRedirect.json() as { redirect_uri?: string; url?: string };
  assert.ok(authorizeResult.redirect_uri || authorizeResult.url, JSON.stringify(authorizeResult));
  const consentUrl = new URL(authorizeResult.redirect_uri ?? authorizeResult.url!, baseURL);
  assert.equal(consentUrl.pathname, "/oauth/consent");
  const consentPage = await request(consentUrl.pathname + consentUrl.search, { headers: { Cookie: cookie } });
  assert.equal(consentPage.status, 200);
  const consent = await request("/api/auth/oauth2/consent", {
    method: "POST", headers: { Cookie: cookie },
    body: json({ accept: true, oauth_query: consentUrl.search.slice(1) }),
  });
  assert.equal(consent.status, 200, await consent.clone().text());
  const consentResult = await consent.json() as { redirect_uri?: string; url?: string };
  assert.ok(consentResult.redirect_uri || consentResult.url, JSON.stringify(consentResult));
  const redirect = new URL(consentResult.redirect_uri ?? consentResult.url!);
  assert.equal(redirect.searchParams.get("state"), "test-state");
  const code = redirect.searchParams.get("code");
  assert.ok(code);
  const token = await request("/api/auth/oauth2/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code", client_id: client.client_id, client_secret: client.client_secret,
      code, redirect_uri: "https://client.example.test/callback",
      code_verifier: verifier, resource: `${baseURL}/mcp`,
    }).toString(),
  });
  assert.equal(token.status, 200, await token.clone().text());
  const { access_token: accessToken, refresh_token: refreshToken } = await token.json() as { access_token: string; refresh_token?: string };
  assert.ok(refreshToken);
  const mcp = await request("/mcp", {
    method: "POST", headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json, text/event-stream" },
    body: json({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "test", version: "1" } } }),
  });
  assert.equal(mcp.status, 200, await mcp.clone().text());
  const createList = await request("/mcp", {
    method: "POST", headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json, text/event-stream" },
    body: json({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "create_shopping_list", arguments: { name: "OAuth groceries" } } }),
  });
  assert.equal(createList.status, 200, await createList.clone().text());
  const created = await mcpResult(createList);
  const list = JSON.parse(created.result.content[0].text) as { id: string; name: string };
  assert.equal(list.name, "OAuth groceries");
  const addItem = await request("/mcp", {
    method: "POST", headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json, text/event-stream" },
    body: json({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "add_item", arguments: { listId: list.id, name: "Milk" } } }),
  });
  assert.equal(addItem.status, 200, await addItem.clone().text());
  const added = await mcpResult(addItem);
  assert.equal((JSON.parse(added.result.content[0].text) as { name: string }).name, "Milk");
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
  sqlite?.close();
  rmSync(directory, { recursive: true, force: true });
});
