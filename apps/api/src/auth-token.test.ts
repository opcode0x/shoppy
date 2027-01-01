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
process.env.DATABASE_URL = ""; // Integration fixtures must never use an inherited server database.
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

test("tRPC uses the same authenticated shopping service as the REST API", async () => {
  const cookie = await createUserAndSignIn("tRPC User", "trpc@example.test", "a-strong-test-password");
  const created = await request("/trpc/createList?batch=1", {
    method: "POST",
    headers: { Cookie: cookie },
    body: json({ 0: { name: "Typed list", icon: "basket.fill" } }),
  });
  assert.equal(created.status, 200, await created.clone().text());
  const body = await created.json() as Array<{ result: { data: { name: string } } }>;
  assert.ok(body[0]?.result.data, JSON.stringify(body));
  assert.equal(body[0]?.result.data.name, "Typed list");
  const lists = await request("/api/lists", { headers: { Cookie: cookie } });
  assert.equal((await lists.json() as Array<{ name: string }>)[0]?.name, "Typed list");
});

test("share links require owner control and explicit acceptance, and can be revoked", async () => {
  const owner = await createUserAndSignIn("Link Owner", "link-owner@example.test", "a-strong-test-password");
  const recipient = await createUserAndSignIn("Link Recipient", "link-recipient@example.test", "a-strong-test-password");
  const later = await createUserAndSignIn("Later Recipient", "link-later@example.test", "a-strong-test-password");
  const created = await request("/api/lists", { method: "POST", headers: { Cookie: owner }, body: json({ name: "Shared by link" }) });
  assert.equal(created.status, 201);
  const list = await created.json() as { id: string };
  const unauthorized = await request(`/api/lists/${list.id}/share-link`, { method: "POST" });
  assert.equal(unauthorized.status, 401);
  const nonOwner = await request(`/api/lists/${list.id}/share-link`, { method: "POST", headers: { Cookie: recipient } });
  assert.equal(nonOwner.status, 404);
  const createdLink = await request(`/api/lists/${list.id}/share-link`, { method: "POST", headers: { Cookie: owner } });
  assert.equal(createdLink.status, 201);
  const link = await createdLink.json() as { token: string };
  assert.match(link.token, /^[0-9a-f]{64}$/);
  const landing = await request(`/invite/${link.token}`);
  assert.equal(landing.status, 200);
  assert.match(await landing.text(), new RegExp(`shoppy:///invite/${link.token}`));
  assert.equal(landing.headers.get("cache-control"), "no-store");
  const again = await request(`/api/lists/${list.id}/share-link`, { method: "POST", headers: { Cookie: owner } });
  assert.equal((await again.json() as { token: string }).token, link.token);
  const sharing = await request(`/api/lists/${list.id}/sharing`, { headers: { Cookie: owner } });
  assert.equal((await sharing.json() as { shareLink: { token: string } }).shareLink.token, link.token);
  const privateSharing = await request(`/api/lists/${list.id}/sharing`, { headers: { Cookie: recipient } });
  assert.equal(privateSharing.status, 404);
  const preview = await request(`/api/share-links/${link.token}`, { headers: { Cookie: recipient } });
  assert.deepEqual(await preview.json(), { listId: list.id, listName: "Shared by link", invitedByName: "Link Owner", alreadyJoined: false });
  const before = await request(`/api/lists/${list.id}`, { headers: { Cookie: recipient } });
  assert.equal(before.status, 404);
  const accepted = await request(`/api/share-links/${link.token}/accept`, { method: "POST", headers: { Cookie: recipient } });
  assert.equal(accepted.status, 200);
  assert.equal((await accepted.json() as { role: string }).role, "member");
  const repeat = await request(`/api/share-links/${link.token}/accept`, { method: "POST", headers: { Cookie: recipient } });
  assert.equal(repeat.status, 200);
  const memberSharing = await request(`/api/lists/${list.id}/sharing`, { headers: { Cookie: recipient } });
  assert.equal((await memberSharing.json() as { shareLink: unknown }).shareLink, null);
  const nonOwnerRevoke = await request(`/api/lists/${list.id}/share-link`, { method: "DELETE", headers: { Cookie: recipient } });
  assert.equal(nonOwnerRevoke.status, 403);
  const revoked = await request(`/api/lists/${list.id}/share-link`, { method: "DELETE", headers: { Cookie: owner } });
  assert.equal(revoked.status, 204);
  const invalid = await request(`/api/share-links/${link.token}/accept`, { method: "POST", headers: { Cookie: later } });
  assert.equal(invalid.status, 404);
  const stillMember = await request(`/api/lists/${list.id}`, { headers: { Cookie: recipient } });
  assert.equal(stillMember.status, 200);
});

test("push events target collaborators and group item changes", async () => {
  const owner = await createUserAndSignIn("Push Owner", "push-owner@example.test", "a-strong-test-password");
  const recipient = await createUserAndSignIn("Push Recipient", "push-recipient@example.test", "a-strong-test-password");
  const token = "ExpoPushToken[test_push_recipient]";
  assert.equal((await request("/api/push-token", { method: "PUT", headers: { Cookie: recipient }, body: json({ token }) })).status, 204);
  const listResponse = await request("/api/lists", { method: "POST", headers: { Cookie: owner }, body: json({ name: "Push groceries" }) });
  const list = await listResponse.json() as { id: string };
  assert.equal((await request(`/api/lists/${list.id}/invitations`, { method: "POST", headers: { Cookie: owner }, body: json({ email: "push-recipient@example.test" }) })).status, 201);
  const queued = sqlite!.prepare("SELECT kind, item_count FROM push_queue WHERE list_id = ? ORDER BY created_at").all(list.id) as Array<{ kind: string; item_count: number }>;
  assert.deepEqual(queued, [{ kind: "invitation", item_count: 1 }]);
  const invitations = await (await request("/api/invitations", { headers: { Cookie: recipient } })).json() as Array<{ id: string }>;
  await request(`/api/invitations/${invitations[0].id}/accept`, { method: "POST", headers: { Cookie: recipient } });
  for (const name of ["Milk", "Bread"]) assert.equal((await request(`/api/lists/${list.id}/items`, { method: "POST", headers: { Cookie: owner }, body: json({ name }) })).status, 201);
  const items = await (await request(`/api/lists/${list.id}/items`, { headers: { Cookie: owner } })).json() as Array<{ id: string }>;
  await request(`/api/lists/${list.id}/items/${items[0].id}`, { method: "DELETE", headers: { Cookie: owner } });
  const changes = sqlite!.prepare("SELECT kind, item_count FROM push_queue WHERE list_id = ? AND kind != 'invitation' ORDER BY kind").all(list.id) as Array<{ kind: string; item_count: number }>;
  assert.deepEqual(changes, [{ kind: "added", item_count: 2 }, { kind: "removed", item_count: 1 }]);
  assert.equal((await request("/api/push-token", { method: "DELETE", headers: { Cookie: recipient }, body: json({ token }) })).status, 204);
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
  const mcpEnvelope = async (response: Response) => {
    const body = await response.text();
    const data = response.headers.get("content-type")?.includes("text/event-stream")
      ? body.split("\n").filter((line) => line.startsWith("data: ")).at(-1)?.slice(6)
      : body;
    return JSON.parse(data ?? "null") as { result: Record<string, any> };
  };
  const mcpResult = async (response: Response) => {
    return await mcpEnvelope(response) as { result: { content: Array<{ text: string }> } };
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
  const initialized = await mcpEnvelope(mcp);
  assert.equal(initialized.result.serverInfo.title, "Shoppy");
  assert.equal(initialized.result.serverInfo.icons[0].src, `${baseURL}/mcp-icon.png`);
  const icon = await request("/mcp-icon.png");
  assert.equal(icon.status, 200);
  assert.match(icon.headers.get("content-type") ?? "", /image\/png/);
  const toolsResponse = await request("/mcp", {
    method: "POST", headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json, text/event-stream" },
    body: json({ jsonrpc: "2.0", id: 4, method: "tools/list" }),
  });
  assert.equal(toolsResponse.status, 200, await toolsResponse.clone().text());
  const tools = (await mcpEnvelope(toolsResponse)).result.tools as Array<{ name: string; annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean; openWorldHint?: boolean } }>;
  for (const name of ["list_shopping_lists", "list_invitations", "list_sharing", "list_items"]) {
    assert.equal(tools.find((tool) => tool.name === name)?.annotations?.readOnlyHint, true, name);
  }
  for (const [name, destructive] of [["add_items", false], ["archive_items", true], ["delete_items", true]] as const) {
    assert.deepEqual(tools.find((tool) => tool.name === name)?.annotations, { readOnlyHint: false, destructiveHint: destructive, openWorldHint: false }, name);
  }
  assert.notEqual(tools.find((tool) => tool.name === "delete_item")?.annotations?.readOnlyHint, true);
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
  const callBatch = async (name: string, args: unknown) => {
    const response = await request("/mcp", {
      method: "POST", headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json, text/event-stream" },
      body: json({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name, arguments: args } }),
    });
    assert.equal(response.status, 200, await response.clone().text());
    const envelope = await mcpResult(response);
    return JSON.parse(envelope.result.content[0].text) as any;
  };
  const batch = await callBatch("add_items", { listId: list.id, items: [{ name: "Eggs" }, { name: "Bread", category: "Bakery" }] }) as Array<{ id: string }>;
  assert.equal(batch.length, 2);
  const completed = await request(`/api/lists/${list.id}/items/${batch[0].id}`, { method: "PATCH", headers: { Cookie: cookie }, body: json({ completed: true }) });
  assert.equal(completed.status, 200);
  const archived = await callBatch("archive_items", { listId: list.id, itemIds: [batch[0].id] }) as Array<{ archivedAt: string | null }>;
  assert.ok(archived[0].archivedAt);
  assert.deepEqual(await callBatch("delete_items", { listId: list.id, itemIds: [batch[0].id, batch[1].id] }), { deleted: 2 });
});

test("mobile inactivity renews only server-marked sessions while web remains seven days", async () => {
  const { auth } = await import("./auth.js");
  const { adapter } = await auth.$context;
  const day = 24 * 60 * 60 * 1000;
  await addUser("Mobile Lifetime", "mobile-lifetime@example.test", "a-strong-test-password");
  const login = async (mobile: boolean) => {
    const response = await request("/api/auth/sign-in/email", { method: "POST", headers: { "cf-connecting-ip": `127.0.0.${++signInSequence}`, ...(mobile ? { "x-shoppy-client": "mobile" } : {}) }, body: json({ email: "mobile-lifetime@example.test", password: "a-strong-test-password", mobileSession: true }) });
    assert.equal(response.status, 200);
    const body = await response.json() as { user: { id: string } };
    assert.ok(body.user.id);
    assert.ok(response.headers.getSetCookie().some((cookie) => new RegExp(`max-age=${(mobile ? 90 : 7) * 86400}`, "i").test(cookie)));
    return response.headers.getSetCookie().map((header) => header.split(";")[0]).join("; ");
  };
  const session = async (cookie: string, mobileHeader = false) => {
    const response = await request("/api/auth/get-session", { headers: { Cookie: cookie, ...(mobileHeader ? { "x-shoppy-client": "mobile" } : {}) } });
    assert.equal(response.status, 200);
    return { response, data: await response.json() as { session: { id: string; expiresAt: string; mobileSession: boolean } } | null };
  };
  for (const mobile of [false, true, false]) {
    const cookie = await login(mobile);
    const first = (await session(cookie)).data!;
    assert.equal(first.session.mobileSession, mobile);
    assert.ok(Math.abs(new Date(first.session.expiresAt).getTime() - Date.now() - (mobile ? 90 : 7) * day) < 5000);
    // Two days since the previous issue/renewal, with a still-valid session.
    await adapter.update({ model: "session", where: [{ field: "id", value: first.session.id }], update: { expiresAt: new Date(Date.now() + ((mobile ? 90 : 7) - 2) * day), updatedAt: new Date(Date.now() - 2 * day) } });
    const renewed = await session(cookie, true); // A header cannot upgrade a web session.
    assert.ok(Math.abs(new Date(renewed.data!.session.expiresAt).getTime() - Date.now() - (mobile ? 90 : 7) * day) < 5000);
    assert.ok(renewed.response.headers.getSetCookie().some((entry) => new RegExp(`max-age=${(mobile ? 90 : 7) * 86400}`, "i").test(entry)));
    // Within updateAge, checks preserve the expiry rather than writing on every request.
    const unchanged = (await session(cookie, true)).data!;
    assert.equal(unchanged.session.expiresAt, renewed.data!.session.expiresAt);
    if (mobile) {
      // A mobile session is still valid after 89 days, including on an auth plugin endpoint.
      await adapter.update({ model: "session", where: [{ field: "id", value: first.session.id }], update: { expiresAt: new Date(Date.now() + day), updatedAt: new Date(Date.now() - 89 * day) } });
      assert.equal((await request("/api/auth/api-key/list", { headers: { Cookie: cookie } })).status, 200);
      assert.ok(Math.abs(new Date((await session(cookie)).data!.session.expiresAt).getTime() - Date.now() - 90 * day) < 5000);
    }
    await adapter.update({ model: "session", where: [{ field: "id", value: first.session.id }], update: { expiresAt: new Date(Date.now() - 1000) } });
    const expired = await session(cookie, true);
    assert.equal(expired.data, null);
    assert.ok(expired.response.headers.getSetCookie().some((entry) => /max-age=0/i.test(entry)));
    assert.equal((await request("/api/lists", { headers: { Cookie: cookie } })).status, 401);
  }
  const revoked = await login(true);
  assert.equal((await request("/api/auth/sign-out", { method: "POST", headers: { Cookie: revoked }, body: "{}" })).status, 200);
  assert.equal((await session(revoked, true)).data, null);
});

test("REST batch operations validate all item IDs before changing a list", async () => {
  const cookie = await createUserAndSignIn("Batch User", "batch@example.test", "a-strong-test-password");
  const created = await request("/api/lists", { method: "POST", headers: { Cookie: cookie }, body: json({ name: "Batch list" }) });
  const list = await created.json() as { id: string };
  const url = `/api/lists/${list.id}/items`;
  const add = await request(`${url}/batch`, { method: "POST", headers: { Cookie: cookie }, body: json({ items: [{ name: "Apples" }, { name: "Pears" }] }) });
  assert.equal(add.status, 201, await add.clone().text());
  const items = await add.json() as Array<{ id: string }>;
  assert.equal(items.length, 2);
  const beforeCheck = await request(url, { headers: { Cookie: cookie } });
  const orderBeforeCheck = (await beforeCheck.json() as Array<{ id: string }>).map((item) => item.id);
  assert.deepEqual(orderBeforeCheck, [...items.map((item) => item.id)].sort());
  const badAdd = await request(`${url}/batch`, { method: "POST", headers: { Cookie: cookie }, body: json({ items: [{ name: "Plums" }, { name: "" }] }) });
  assert.equal(badAdd.status, 400);
  const afterBadAdd = await request(url, { headers: { Cookie: cookie } });
  assert.equal((await afterBadAdd.json() as unknown[]).length, 2);
  const badArchive = await request(`${url}/batch/archive`, { method: "POST", headers: { Cookie: cookie }, body: json({ itemIds: items.map((item) => item.id) }) });
  assert.equal(badArchive.status, 409);
  const complete = await request(`${url}/${items[0].id}`, { method: "PATCH", headers: { Cookie: cookie }, body: json({ completed: true }) });
  assert.equal(complete.status, 200);
  const afterCheck = await request(url, { headers: { Cookie: cookie } });
  assert.deepEqual((await afterCheck.json() as Array<{ id: string }>).map((item) => item.id), orderBeforeCheck);
  const mixedArchive = await request(`${url}/batch/archive`, { method: "POST", headers: { Cookie: cookie }, body: json({ itemIds: items.map((item) => item.id) }) });
  assert.equal(mixedArchive.status, 409);
  const stillActive = await request(url, { headers: { Cookie: cookie } });
  assert.equal((await stillActive.json() as unknown[]).length, 2);
  const missingDelete = await request(`${url}/batch/delete`, { method: "POST", headers: { Cookie: cookie }, body: json({ itemIds: [items[0].id, "missing"] }) });
  assert.equal(missingDelete.status, 404);
  const remaining = await request(url, { headers: { Cookie: cookie } });
  assert.equal((await remaining.json() as unknown[]).length, 2);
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
  const createList = await request("/api/lists", { method: "POST", headers: { Cookie: cookie }, body: json({ name: "Shared test", icon: "cart.fill" }) });
  assert.equal(createList.status, 201);
  const sharedList = await createList.json() as { id: string; icon: string | null };
  assert.equal(sharedList.icon, "cart.fill");
  const appearance = await request(`/api/lists/${sharedList.id}`, { method: "PATCH", headers: { Cookie: cookie }, body: json({ icon: "cart.fill" }) });
  assert.equal(appearance.status, 200);
  const updatedList = await appearance.json() as { icon: string };
  assert.equal(updatedList.icon, "cart.fill");
  const refreshedList = await request(`/api/lists/${sharedList.id}`, { headers: { Cookie: cookie } });
  assert.equal((await refreshedList.json() as { icon: string }).icon, "cart.fill");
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
  const forbiddenAppearance = await request(`/api/lists/${sharedList.id}`, { method: "PATCH", headers: { Cookie: otherCookie }, body: json({ icon: "cart.fill" }) });
  assert.equal(forbiddenAppearance.status, 403);
  const addSharedItem = await request(`/api/lists/${sharedList.id}/items`, { method: "POST", headers: { Cookie: otherCookie }, body: json({ name: "Bread", description: "Sourdough loaf", quantity: "2 loaves", productUrl: "https://example.com/bread" }) });
  assert.equal(addSharedItem.status, 201);
  const sharedItem = await addSharedItem.json() as { description: string; quantity: string; productUrl: string };
  assert.equal(sharedItem.description, "Sourdough loaf");
  assert.equal(sharedItem.quantity, "2 loaves");
  assert.equal(sharedItem.productUrl, "https://example.com/bread");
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
