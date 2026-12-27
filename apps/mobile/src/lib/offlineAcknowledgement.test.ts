import assert from "node:assert/strict";
import test from "node:test";
import { QueryClient } from "@tanstack/react-query";
import type { ShoppingItem } from "@shoppy/shared";
import { OfflineQueue, OfflineQueueError, type QueuedChange } from "./offlineQueueStore.js";

type Journal = { version: 2; changes: QueuedChange[]; inFlight: string | null };
const operation = (id: string, procedure: QueuedChange["procedure"] = "archiveCompleted"): QueuedChange => ({ id, procedure, listId: "list", input: { listId: "list" } });
function storage(initial: QueuedChange[] = []) {
  return {
    bytes: JSON.stringify(initial),
    fail: (_journal: Journal): false | "before" | "after" => false,
    read: async function () { return this.bytes; },
    write: async function (value: string) {
      const fault = this.fail(JSON.parse(value));
      if (fault === "before") throw Error("disk full");
      this.bytes = value;
      if (fault === "after") throw Error("lost native completion");
    },
    remove: async function () { this.bytes = "[]"; },
  };
}
function clientWithInvalidations() {
  const client = new QueryClient();
  const invalidated: unknown[] = [];
  client.invalidateQueries = async (filters) => { invalidated.push(filters?.queryKey); };
  return { client, invalidated };
}

for (const timing of ["before", "after"] as const) {
  test(`acknowledgement write rejected ${timing} replacement keeps status consistent and retries saving without a resend`, async () => {
    const change = operation("accepted");
    const file = storage([change]);
    const { client, invalidated } = clientWithInvalidations();
    const queue = new OfflineQueue(file, client);
    await queue.load();
    file.fail = (journal) => journal.changes.length === 0 ? timing : false;
    let sends = 0;
    await queue.flush(async () => { sends++; });
    assert.equal(sends, 1);
    assert.equal(queue.hasPending(), true);
    assert.equal(queue.getSnapshot().pending, 1);
    assert.equal(queue.getSnapshot().syncing, false);
    assert.equal(queue.getSnapshot().localIssue, "storage");
    assert.equal(queue.getSnapshot().error, "sync.storageError");
    assert.equal(queue.hasPendingForList("list"), false, "confirmed changes must not suppress a server refresh");
    assert.equal(queue.shouldPreserveOnSignOut(), true);
    assert.deepEqual(invalidated, [["lists"], ["items"]]);
    await assert.rejects(queue.enqueue(operation("new")), OfflineQueueError);
    await queue.flush(async () => { sends++; });
    await queue.retry(async () => { sends++; });
    assert.equal(sends, 1, "even another failed persistence retry must not send the accepted action");
    file.fail = () => false;
    await queue.retry(async () => { sends++; });
    assert.equal(sends, 1);
    assert.equal(queue.hasPending(), false);
    assert.equal(queue.getSnapshot().pending, 0);
    assert.equal(queue.getSnapshot().error, null);
    assert.equal(queue.getSnapshot().localIssue, null);
    assert.equal(queue.shouldPreserveOnSignOut(), false);
    assert.deepEqual(JSON.parse(file.bytes), { version: 2, changes: [], inFlight: null });
  });
}

test("acknowledgement failure stops later operations; persistence retry then resumes the remaining queue in order", async () => {
  const file = storage([operation("first"), operation("second", "deleteArchived")]);
  const queue = new OfflineQueue(file, new QueryClient());
  await queue.load();
  file.fail = (journal) => journal.changes.length === 1 && journal.inFlight === null ? "before" : false;
  const sent: string[] = [];
  await queue.flush(async (change) => { sent.push(change.id); });
  assert.deepEqual(sent, ["first"]);
  assert.equal(queue.getSnapshot().pending, 2);
  assert.equal(JSON.parse(file.bytes).inFlight, "first");
  file.fail = () => false;
  await queue.retry(async (change) => { sent.push(change.id); });
  assert.deepEqual(sent, ["first", "second"]);
  assert.equal(queue.getSnapshot().pending, 0);
});

for (const procedure of ["archiveCompleted", "deleteArchived"] as const) {
  test(`restart after accepted ${procedure} never silently replays the bulk action against newer items`, async () => {
    const change = operation("bulk", procedure);
    const file = storage([change, operation("tail", "deleteArchived")]);
    const before = new OfflineQueue(file, new QueryClient());
    await before.load();
    file.fail = (journal) => journal.inFlight === null && journal.changes.length === 1 ? "before" : false;
    const affected: string[] = [];
    let candidates = ["old-item"];
    await before.flush(async () => { affected.push(...candidates); candidates = []; });
    candidates.push("new-item");
    const client = new QueryClient();
    const item: ShoppingItem = { id: "new-item", listId: "list", name: "Milk", category: null, description: null, quantity: null, productUrl: null, completedAt: "now", archivedAt: null, createdAt: "now", updatedAt: "now" };
    client.setQueryData(["items", "list", false], [item]);
    const after = new OfflineQueue(file, client);
    await after.load();
    after.reapplyToCache();
    assert.deepEqual(client.getQueryData(["items", "list", false]), [item]);
    assert.equal(after.getSnapshot().localIssue, "uncertain");
    assert.equal(after.getSnapshot().uncertainChange?.procedure, procedure);
    const sent: string[] = [];
    const send = async (entry: QueuedChange) => { sent.push(entry.id); if (entry.id === "bulk") affected.push(...candidates); };
    await after.flush(send);
    await after.flush(send, true);
    await after.retry(send);
    await after.flushInBackground(send);
    assert.deepEqual(sent, []);
    assert.deepEqual(affected, ["old-item"]);
    file.fail = () => false;
    await after.resolveUncertain("skip", send);
    assert.deepEqual(sent, ["tail"]);
    assert.deepEqual(affected, ["old-item"]);
    assert.equal(after.getSnapshot().pending, 0);
  });
}

test("intent must be saved before any request; a failed write cannot send a mutation", async () => {
  const file = storage([operation("first")]);
  const queue = new OfflineQueue(file, new QueryClient());
  await queue.load();
  file.fail = (journal) => journal.inFlight ? "before" : false;
  let sends = 0;
  await queue.flush(async () => { sends++; });
  assert.equal(sends, 0);
  assert.equal(queue.getSnapshot().localIssue, "storage");
  assert.equal(queue.getSnapshot().pending, 1);
  assert.deepEqual(JSON.parse(file.bytes), [operation("first")]);
  file.fail = () => false;
  await queue.retry(async (change) => {
    assert.equal(JSON.parse(file.bytes).inFlight, change.id);
    sends++;
  });
  assert.equal(sends, 1);
  assert.equal(queue.getSnapshot().pending, 0);
});

test("a committed intent with a lost local completion is conservatively uncertain on restart, even before a send", async () => {
  const file = storage([operation("first")]);
  const before = new OfflineQueue(file, new QueryClient());
  await before.load();
  file.fail = (journal) => journal.inFlight ? "after" : false;
  await before.flush(async () => { assert.fail("intent write did not resolve"); });
  const after = new OfflineQueue(file, new QueryClient());
  await after.load();
  await after.retry(async () => { assert.fail("no implicit replay of an uncertain intent"); });
  assert.equal(after.getSnapshot().localIssue, "uncertain");
});

test("a committed acknowledgement with a lost local completion is empty after restart", async () => {
  const file = storage([operation("first")]);
  const before = new OfflineQueue(file, new QueryClient());
  await before.load();
  file.fail = (journal) => journal.changes.length === 0 ? "after" : false;
  await before.flush(async () => {});
  const after = new OfflineQueue(file, new QueryClient());
  await after.load();
  await after.flush(async () => { assert.fail("accepted operation was already removed durably"); });
  assert.equal(after.getSnapshot().pending, 0);
  assert.equal(after.getSnapshot().localIssue, null);
});

test("lost responses require an explicit resend decision; normal Retry cannot bypass uncertainty", async () => {
  const file = storage([operation("first")]);
  const queue = new OfflineQueue(file, new QueryClient());
  await queue.load();
  let sends = 0;
  await queue.flush(async () => { sends++; throw Object.assign(Error("lost response"), { networkFailure: true }); });
  assert.equal(queue.getSnapshot().localIssue, "uncertain");
  await queue.retry(async () => { sends++; });
  assert.equal(sends, 1);
  await queue.resolveUncertain("retry", async () => { sends++; });
  assert.equal(sends, 2);
  assert.equal(queue.getSnapshot().pending, 0);
});

test("an ambiguous online fallback is saved as uncertain and cannot automatically replay after restart", async () => {
  const file = storage();
  const before = new OfflineQueue(file, new QueryClient());
  await before.load();
  await before.enqueue(operation("online"), true);
  const after = new OfflineQueue(file, new QueryClient());
  await after.load();
  assert.equal(after.getSnapshot().localIssue, "uncertain");
  await after.flush(async () => { assert.fail("an uncertain online fallback must not replay"); }, true);
});

test("failed reconciliation saves the decision in memory; Retry persists a skip and preserves later operations", async () => {
  const file = storage();
  const queue = new OfflineQueue(file, new QueryClient());
  await queue.load();
  await queue.enqueue(operation("uncertain"), true);
  file.fail = (journal) => journal.inFlight === null ? "before" : false;
  let sends = 0;
  await queue.resolveUncertain("skip", async () => { sends++; });
  assert.equal(sends, 0);
  assert.equal(queue.getSnapshot().localIssue, "storage");
  const restarted = new OfflineQueue(file, new QueryClient());
  await restarted.load();
  assert.equal(restarted.getSnapshot().localIssue, "uncertain");
  file.fail = () => false;
  await queue.retry(async () => { sends++; });
  assert.equal(sends, 0);
  assert.equal(queue.getSnapshot().pending, 0);
});

test("a definitely unsent request can retry safely after saving marker cleanup", async () => {
  const file = storage([operation("first")]);
  const queue = new OfflineQueue(file, new QueryClient());
  await queue.load();
  file.fail = (journal) => journal.inFlight === null ? "before" : false;
  let sends = 0;
  await queue.flush(async () => { sends++; throw Object.assign(Error("offline"), { networkFailure: true, definitelyNotSent: true }); });
  assert.equal(queue.getSnapshot().localIssue, "storage");
  file.fail = () => false;
  await queue.retry(async () => { sends++; });
  assert.equal(sends, 2);
  assert.equal(queue.getSnapshot().pending, 0);
});

test("enqueue during a request is retained when the accepted head is committed", async () => {
  const file = storage([operation("first")]);
  const queue = new OfflineQueue(file, new QueryClient());
  await queue.load();
  const sent: string[] = [];
  await queue.flush(async (change) => {
    sent.push(change.id);
    if (change.id === "first") {
      assert.equal(queue.shouldPreserveOnSignOut(), true);
      await queue.enqueue(operation("second", "deleteArchived"));
      assert.equal(JSON.parse(file.bytes).inFlight, "first");
    }
  });
  assert.deepEqual(sent, ["first", "second"]);
  assert.equal(queue.getSnapshot().pending, 0);
});

test("background flush consumes acknowledgement failures and unexpected rejected promises", async () => {
  const file = storage([operation("first")]);
  const queue = new OfflineQueue(file, new QueryClient());
  await queue.load();
  file.fail = (journal) => journal.inFlight === null ? "before" : false;
  await queue.flushInBackground(async () => {});
  assert.equal(queue.getSnapshot().localIssue, "storage");
  queue.flush = async () => { throw Error("unexpected failure"); };
  await queue.flushInBackground(async () => {});
  assert.equal(queue.getSnapshot().localIssue, "background");
  assert.equal(queue.getSnapshot().syncing, false);
});

test("failed background cache refresh cannot become an unhandled rejection after a server mutation", async () => {
  const file = storage([operation("first")]);
  const client = new QueryClient();
  let invalidations = 0;
  client.invalidateQueries = async () => { invalidations++; throw Error("refresh failed"); };
  const queue = new OfflineQueue(file, client);
  await queue.load();
  await queue.flushInBackground(async () => {});
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(invalidations, 2);
  assert.equal(queue.getSnapshot().pending, 0);
});

test("a stale reconciliation confirmation cannot resolve a different uncertain operation", async () => {
  const queue = new OfflineQueue(storage(), new QueryClient());
  await queue.load();
  await queue.enqueue(operation("old"), true);
  await queue.resolveUncertain("skip", async () => {}, "old");
  await queue.enqueue(operation("new"), true);
  await queue.resolveUncertain("skip", async () => { assert.fail("stale decision must not run"); }, "old");
  assert.equal(queue.getSnapshot().uncertainChange?.id, "new");
  assert.equal(queue.getSnapshot().pending, 1);
});

test("failed discard preserves pending state and excludes background sync until the failure is handled", async () => {
  const file = storage([operation("first")]);
  const queue = new OfflineQueue(file, new QueryClient());
  await queue.load();
  file.remove = async () => { throw Error("cannot remove"); };
  assert.equal(await queue.discard(), false);
  assert.equal(queue.getSnapshot().pending, 1);
  assert.equal(queue.getSnapshot().syncing, false);
  assert.equal(queue.getSnapshot().localIssue, "storage");
  assert.equal(queue.shouldPreserveOnSignOut(), true);
  await queue.flushInBackground(async () => { assert.fail("must stay blocked after a storage failure"); });
});

test("discard locks the queue before awaiting storage so a concurrent background flush cannot send discarded changes", async () => {
  const queue = new OfflineQueue(storage([operation("first")]), new QueryClient());
  await queue.load();
  const discarding = queue.discard();
  await queue.flushInBackground(async () => { assert.fail("discard is already in progress"); });
  assert.equal(await discarding, true);
  assert.equal(queue.getSnapshot().pending, 0);
});

test("confirmed authentication preflight rejection stays paused by the sender and can resume after verified reauthentication", async () => {
  const file = storage([operation("first")]);
  const queue = new OfflineQueue(file, new QueryClient());
  await queue.load();
  await queue.flushInBackground(async () => { throw Object.assign(Error("sign in required"), { authenticationRequired: true, definitelyNotSent: true }); });
  assert.equal(queue.getSnapshot().pending, 1);
  assert.equal(queue.getSnapshot().localIssue, null);
  assert.equal(queue.getSnapshot().error, null, "authentication-needed guidance belongs to the session overlay");
  assert.equal(JSON.parse(file.bytes).inFlight, null);
  let sends = 0;
  await queue.flushInBackground(async () => { sends++; });
  assert.equal(sends, 1, "the verified sender can resume without a forced queue retry");
});

test("an authentication flag without confirmed non-application must never bypass uncertain-outcome protection", async () => {
  const file = storage([operation("first")]);
  const queue = new OfflineQueue(file, new QueryClient());
  await queue.load();
  await queue.flushInBackground(async () => { throw Object.assign(Error("unknown authentication failure"), { authenticationRequired: true }); });
  assert.equal(queue.getSnapshot().localIssue, "uncertain");
  await queue.retry(async () => { assert.fail("only a confirmed non-applied auth rejection is resumable"); });
});

for (const journal of [
  { version: 3, changes: [operation("first")], inFlight: null },
  { version: 2, changes: [operation("first"), operation("second")], inFlight: "second" },
  { version: 2, changes: [], inFlight: "missing" },
  { version: 2, changes: [operation("first")] },
]) {
  test(`invalid or unsupported journal remains protected by issue 4: ${JSON.stringify(journal)}`, async () => {
    const file = storage();
    file.bytes = JSON.stringify(journal);
    const before = file.bytes;
    const queue = new OfflineQueue(file, new QueryClient());
    await queue.load();
    assert.equal(queue.getSnapshot().recoveryBlocked, true);
    await assert.rejects(queue.enqueue(operation("new")), OfflineQueueError);
    await queue.retry(async () => { assert.fail("invalid journal must not send"); });
    assert.equal(file.bytes, before);
  });
}
