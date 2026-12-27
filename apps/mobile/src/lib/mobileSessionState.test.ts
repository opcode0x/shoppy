import assert from "node:assert/strict";
import test from "node:test";
import { QueryClient, dehydrate } from "@tanstack/react-query";
import { persistQueryClientRestore } from "@tanstack/react-query-persist-client";
import { AuthenticationRequiredError, ConnectionRequiredError, MobileSessionState, isAuthenticationError, isConfirmedAuthenticationError, readLocalIdentity, type LocalIdentity } from "./mobileSessionState.js";
import { OfflineQueue, type QueuedChange } from "./offlineQueueStore.js";
import { mutateWithQueue } from "./queuedMutation.js";
import { shoppingTransport } from "./shoppingTransport.js";
import { offlineCachePolicy } from "./offlineCachePolicy.js";

const alice = { id: "alice", email: "alice@example.test", name: "Alice" };
const bob = { id: "bob", email: "bob@example.test", name: "Bob" };
const change: QueuedChange = { id: "offline-edit", listId: "list", procedure: "archiveCompleted", input: { listId: "list" } };
function storage(initial: string | null = null) {
  let value = initial;
  return { read: async () => value, write: async (next: string) => { value = next; }, remove: async () => { value = null; } };
}
async function verify(access: MobileSessionState, user: LocalIdentity = alice, cookie = "synthetic-session") {
  await access.check(async () => ({ data: { user, session: { expiresAt: new Date(Date.now() + 90 * 86400_000) } }, cookie }), user.id);
}

test("expired offline startup restores historical local identity and shopping data older than 90 days without authorizing sync", async () => {
  const prefix = "server-a";
  const legacy = JSON.stringify({ user: alice, session: { expiresAt: "2025-01-01T00:00:00.000Z" } });
  const values = new Map([[`${prefix}_session_data`, legacy]]);
  const access = new MobileSessionState("https://a.example.test", { read: () => readLocalIdentity(async (key) => values.get(key) ?? null, prefix), write: async (value) => { values.set(`${prefix}_local_identity`, value); } });
  await access.load();
  assert.deepEqual(access.getSnapshot().identity, alice);
  assert.equal(access.canSend(), false);
  assert.throws(() => access.capture(), AuthenticationRequiredError);
  assert.ok(values.has(`${prefix}_local_identity`)); // A null online session cannot erase the migrated identity next launch.
  const previous = new QueryClient();
  previous.setQueryData(["lists"], [{ id: "list", name: "Saved groceries" }]);
  previous.setQueryData(["items", "list", false], [{ id: "item", name: "Milk" }]);
  // An unsuccessful refetch still has useful saved data and must remain persisted.
  previous.getQueryCache().find({ queryKey: ["lists"] })!.setState({ status: "error" });
  const saved = { timestamp: Date.now() - 120 * 86400_000, buster: offlineCachePolicy.buster, clientState: dehydrate(previous, offlineCachePolicy.dehydrateOptions) };
  const client = new QueryClient({ defaultOptions: { queries: { enabled: () => access.canSend(), gcTime: Infinity } } });
  await persistQueryClientRestore({ queryClient: client, ...offlineCachePolicy, persister: { restoreClient: async () => saved, persistClient: async () => {}, removeClient: async () => { assert.fail("auth age must not remove shopping data"); } } });
  assert.deepEqual(client.getQueryData(["lists"]), [{ id: "list", name: "Saved groceries" }]);
  assert.deepEqual(client.getQueryData(["items", "list", false]), [{ id: "item", name: "Milk" }]);
  await access.check(async () => ({ data: null, cookie: "" }));
  assert.deepEqual(access.getSnapshot().identity, alice);
  assert.equal(access.getSnapshot().authenticated, false);
  previous.clear(); client.clear();
});

test("a connectivity failure preserves local identity and is distinct from confirmed expired/revoked credentials", async () => {
  const access = new MobileSessionState("https://a.example.test", storage(JSON.stringify(alice)));
  await access.load();
  await verify(access);
  await access.check(async () => { throw Error("Network request failed"); });
  assert.equal(access.getSnapshot().connectionUnavailable, true);
  assert.equal(access.canSend(), true); // Current unexpired credential remains usable, subject to server authorization.
  await access.check(async () => ({ data: null, cookie: "", error: { status: 401 } }));
  assert.equal(access.canSend(), false);
  assert.deepEqual(access.getSnapshot().identity, alice);
  assert.equal(isAuthenticationError(Error("Network request failed")), false);
});

test("expired credentials fail local preflight even before the next renewal timer runs", async () => {
  const access = new MobileSessionState("https://a.example.test", storage());
  await verify(access);
  await access.check(async () => ({ data: { user: alice, session: { expiresAt: new Date(Date.now() - 1) } }, cookie: "expired-synthetic" }));
  assert.throws(() => access.capture(), (error) => isConfirmedAuthenticationError(error));
  assert.deepEqual(access.getSnapshot().identity, alice);
});

test("same-account reauthentication resumes the persisted queue exactly once after a confirmed auth pause", async () => {
  const access = new MobileSessionState("https://a.example.test", storage(JSON.stringify(alice)));
  await access.load();
  const file = storage();
  const queue = new OfflineQueue(file, new QueryClient());
  await queue.load();
  access.requireAuthentication();
  assert.equal(await mutateWithQueue(queue, change, async () => { access.capture(alice.id); return "server"; }, () => "saved"), "saved");
  let sends = 0;
  const sender = async () => { access.capture(alice.id); sends++; };
  await queue.flush(sender);
  assert.equal(queue.getSnapshot().pending, 1);
  assert.equal(queue.getSnapshot().localIssue, null);
  assert.equal(JSON.parse((await file.read())!).inFlight, null);
  access.beginSignIn();
  await verify(access, alice, "new-synthetic-session");
  await queue.flush(sender);
  await queue.flush(sender);
  assert.equal(sends, 1);
  assert.equal(queue.getSnapshot().pending, 0);
});

test("another account cannot send an old account's queue, which survives for its original owner", async () => {
  const access = new MobileSessionState("https://a.example.test", storage());
  await verify(access);
  const queue = new OfflineQueue(storage(), new QueryClient());
  await queue.load();
  await queue.enqueue(change);
  access.beginSignIn();
  await verify(access, bob, "bob-synthetic");
  await queue.flush(async () => { access.capture(alice.id); assert.fail("must not send with Bob's credentials"); });
  assert.equal(queue.getSnapshot().pending, 1);
  assert.equal(access.getSnapshot().identity?.id, bob.id);
  assert.equal(access.canSend(), true); // Rejecting an old owner does not sign out the new one.
  access.beginSignIn();
  await verify(access, alice, "alice-new-synthetic");
  let sends = 0;
  await queue.flush(async () => { access.capture(alice.id); sends++; });
  assert.equal(sends, 1);
});

test("logout tombstone prevents cached-session migration or silent reauthentication, including after a restart", async () => {
  const file = storage();
  const access = new MobileSessionState("https://a.example.test", file);
  await verify(access);
  const credential = access.capture();
  await access.forget();
  assert.throws(credential.assertCurrent, AuthenticationRequiredError);
  await verify(access);
  assert.equal(access.getSnapshot().identity, null);
  const restarted = new MobileSessionState(access.server, file);
  await restarted.load();
  await verify(restarted);
  assert.equal(restarted.getSnapshot().identity, null);
  const migrated = await readLocalIdentity(async (key) => key.endsWith("_local_identity") ? file.read() : JSON.stringify({ user: alice }), "prefix");
  assert.equal(JSON.parse(migrated!).signedOut, true);
  restarted.beginSignIn();
  restarted.allowSignIn();
  await verify(restarted);
  assert.equal(restarted.canSend(), true);
});

test("a late session check cannot restore an account after logout or a server transition", async () => {
  for (const transition of ["logout", "server"]) {
    const file = storage(JSON.stringify(alice));
    const access = new MobileSessionState("https://a.example.test", file);
    await access.load();
    let complete!: (result: { data: { user: LocalIdentity; session: { expiresAt: Date } }; cookie: string }) => void;
    const checking = access.check(() => new Promise((resolve) => { complete = resolve; }));
    if (transition === "logout") await access.forget(); else access.dispose();
    complete({ data: { user: bob, session: { expiresAt: new Date(Date.now() + 86400_000) } }, cookie: "late-synthetic" });
    await checking;
    assert.equal(access.canSend(), false);
    assert.notEqual(access.getSnapshot().identity?.id, bob.id);
    assert.notEqual(JSON.parse((await file.read())!).id, bob.id);
  }
});

test("a transport snapshot never changes its cookie or server and cannot send after a server/account transition", async () => {
  const first = new MobileSessionState("https://a.example.test", storage());
  await verify(first, alice, "first-synthetic-cookie");
  let calls = 0;
  const request = shoppingTransport(first, alice.id, async () => { calls++; return new Response("{}"); });
  await verify(first, alice, "renewed-synthetic-cookie");
  assert.equal(request.cookie, "first-synthetic-cookie");
  assert.equal(request.server, "https://a.example.test");
  first.dispose();
  const second = new MobileSessionState("https://b.example.test", storage());
  await verify(second, alice, "second-server-cookie");
  await assert.rejects(request.fetch(`${request.server}/trpc`), (error) => isConfirmedAuthenticationError(error));
  assert.equal(calls, 0);
  assert.equal(second.canSend(), true);
});

test("confirmed server 401 pauses sync, but an account transition after send stays ambiguous", async () => {
  const access = new MobileSessionState("https://a.example.test", storage());
  await verify(access);
  const denied = shoppingTransport(access, alice.id, async () => new Response("{}", { status: 401 }));
  await assert.rejects(denied.fetch("https://a.example.test/trpc"), (error) => isConfirmedAuthenticationError(error));
  assert.equal(access.canSend(), false);
  await verify(access);
  const late = shoppingTransport(access, alice.id, async () => { access.beginSignIn(); await verify(access, bob); return new Response("{}"); });
  await assert.rejects(late.fetch("https://a.example.test/trpc"), (error) => !isConfirmedAuthenticationError(error));
  assert.equal(access.canSend(bob.id), true);
  // An older request's rejection must not clear the new account's credential.
  const old = access.capture(bob.id);
  access.beginSignIn(); await verify(access, alice);
  old.reject();
  assert.equal(access.canSend(alice.id), true);
});

test("authenticationRequired without definitelyNotSent remains uncertain and never automatically replays", async () => {
  const queue = new OfflineQueue(storage(), new QueryClient());
  await queue.load();
  const ambiguous = Object.assign(Error("Authentication context lost after send"), { authenticationRequired: true });
  assert.equal(isAuthenticationError(ambiguous), true);
  assert.equal(isConfirmedAuthenticationError(ambiguous), false);
  await mutateWithQueue(queue, change, async () => { throw ambiguous; }, () => "saved with unresolved outcome");
  assert.equal(queue.getSnapshot().localIssue, "uncertain");
  await queue.flush(async () => { assert.fail("an auth label cannot make an ambiguous operation safe to resend"); }, true);
  assert.equal(queue.getSnapshot().pending, 1);
});


test("an offline startup with an unexpired saved deadline asks for connectivity rather than reauthentication", async () => {
  const file = storage(JSON.stringify({ ...alice, sessionExpiresAt: new Date(Date.now() + 86400_000).toISOString() }));
  const access = new MobileSessionState("https://a.example.test", file);
  await access.load();
  await access.check(async () => { throw Error("No connection"); });
  assert.equal(access.getSnapshot().authenticationRequired, false);
  assert.equal(access.getSnapshot().connectionUnavailable, true);
  assert.equal(access.canSend(), false); // A saved deadline is only a hint for messaging.
  assert.throws(() => access.capture(), ConnectionRequiredError);
  await verify(access);
  assert.equal(access.canSend(), true);
  assert.equal(access.getSnapshot().connectionUnavailable, false);
});

test("background checks cannot silently select another account and a failed sign-in does not remove a logout tombstone", async () => {
  const access = new MobileSessionState("https://a.example.test", storage(JSON.stringify(alice)));
  await access.load();
  await access.check(async () => ({ data: { user: bob, session: { expiresAt: new Date(Date.now() + 86400_000) } }, cookie: "wrong-account-synthetic" }));
  assert.equal(access.getSnapshot().identity?.id, alice.id);
  assert.equal(access.canSend(), false);
  await access.forget();
  access.beginSignIn(); // No successful password response follows.
  await verify(access, bob);
  assert.equal(access.getSnapshot().identity, null);
  access.allowSignIn();
  await verify(access, bob);
  assert.equal(access.getSnapshot().identity?.id, bob.id);
});


test("a delayed local identity read cannot undo a logout tombstone", async () => {
  let finishRead!: (value: string | null) => void;
  let saved: string | null = null;
  const access = new MobileSessionState("https://a.example.test", { read: () => new Promise((resolve) => { finishRead = resolve; }), write: async (value) => { saved = value; } });
  const loading = access.load();
  await access.forget();
  finishRead(JSON.stringify(alice));
  await loading;
  await verify(access);
  assert.equal(access.getSnapshot().identity, null);
  assert.equal(access.canSend(), false);
  assert.equal(JSON.parse(saved!).signedOut, true);
});


test("crossing the saved session deadline immediately blocks sends before the UI expiry timer", async (context) => {
  context.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const access = new MobileSessionState("https://a.example.test", storage());
  await verify(access);
  assert.equal(access.canSend(), true);
  context.mock.timers.tick(90 * 86400_000 + 1);
  assert.equal(access.canSend(), false);
  assert.throws(() => access.capture(), AuthenticationRequiredError);
  assert.equal(access.getSnapshot().authenticationRequired, true);
  assert.deepEqual(access.getSnapshot().identity, alice);
});
