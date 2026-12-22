import assert from "node:assert/strict";
import test from "node:test";
import { QueryClient } from "@tanstack/react-query";
import type { ShoppingItem } from "@shoppy/shared";
import { OfflineQueue, OfflineQueueRecoveryError, type QueuedChange } from "./offlineQueueStore.js";

function storage() {
  let saved: string | null = null;
  return { read: async () => saved, write: async (value: string) => { saved = value; }, remove: async () => { saved = null; } };
}
const item = (id: string): ShoppingItem => ({ id, listId: "list-1", name: "Milk", category: null, description: null, quantity: null, productUrl: null, completedAt: null, archivedAt: null, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" });
const change = (id: string, procedure: QueuedChange["procedure"], input: Record<string, unknown>): QueuedChange => ({ id, procedure, listId: "list-1", input });

test("queued item changes survive a restart and replay in order", async () => {
  const file = storage();
  const before = new OfflineQueue(file, new QueryClient());
  await before.load();
  await before.enqueue(change("op-1", "addItem", { listId: "list-1", input: { clientId: "client-1", name: "Bread", description: "Sourdough loaf" } }));
  await before.enqueue(change("op-2", "updateItem", { listId: "list-1", itemId: "client-1", input: { completed: true } }));
  const cache = new QueryClient();
  cache.setQueryData<ShoppingItem[]>(["items", "list-1", false], [item("milk-1")]);
  cache.setQueryData<ShoppingItem[]>(["items", "list-1", true], []);
  const after = new OfflineQueue(file, cache);
  await after.load();
  after.reapplyToCache();
  assert.equal(after.getSnapshot().pending, 2);
  assert.equal(cache.getQueryData<ShoppingItem[]>(["items", "list-1", false])?.find((entry) => entry.id === "client-1")?.description, "Sourdough loaf");
  assert.equal(typeof cache.getQueryData<ShoppingItem[]>(["items", "list-1", false])?.find((entry) => entry.id === "client-1")?.completedAt, "string");
  const sent: string[] = [];
  await after.flush(async (operation) => { sent.push(operation.id); });
  assert.deepEqual(sent, ["op-1", "op-2"]);
  assert.equal(after.getSnapshot().pending, 0);
  assert.deepEqual(JSON.parse((await file.read())!).changes, []);
});

test("network failures preserve queued changes; server errors require an explicit retry", async () => {
  const file = storage();
  const queue = new OfflineQueue(file, new QueryClient());
  await queue.load();
  await queue.enqueue(change("op-1", "deleteItem", { listId: "list-1", itemId: "milk-1" }));
  await queue.flush(async () => { throw Object.assign(new Error("offline"), { networkFailure: true, definitelyNotSent: true }); });
  assert.equal(queue.getSnapshot().pending, 1);
  assert.equal(queue.getSnapshot().error, null);
  await queue.flush(async () => { throw Object.assign(new Error("Access removed"), { definitelyNotSent: true }); });
  assert.equal(queue.getSnapshot().error, "Access removed");
  let attempts = 0;
  await queue.flush(async () => { attempts++; });
  assert.equal(attempts, 0);
  await queue.flush(async () => { attempts++; }, true);
  assert.equal(attempts, 1);
  assert.equal(queue.getSnapshot().pending, 0);
});

const valid = change("saved-op", "updateItem", { listId: "list-1", itemId: "milk-1", input: { completed: true } });
const invalidFiles: Array<[string, string]> = [
  ["truncated JSON", '[{"id":"saved-op"'],
  ["empty file", ""],
  ["non-array JSON", '{"changes":[]}'],
  ["null", "null"],
  ["mixed valid and invalid entries", JSON.stringify([valid, null])],
  ["unknown procedure from another app version", JSON.stringify([{ ...valid, procedure: "futureOperation" }])],
  ["array input", JSON.stringify([{ ...valid, input: [] }])],
  ["mismatched list", JSON.stringify([{ ...valid, input: { ...valid.input, listId: "other-list" } }])],
  ["invalid mutation body", JSON.stringify([{ ...valid, input: { ...valid.input, input: { completed: "yes" } } }])],
  ["missing item identifier", JSON.stringify([{ ...valid, input: { listId: "list-1", input: {} } }])],
  ["add without a replay-safe client identifier", JSON.stringify([change("add", "addItem", { listId: "list-1", input: { name: "Bread" } })])],
  ["duplicate operation identifiers", JSON.stringify([valid, valid])],
];

for (const [label, saved] of invalidFiles) {
  test(`recovery preserves ${label} through edits, forced sync, discard and restart`, async () => {
    let bytes = saved;
    let writes = 0;
    let removes = 0;
    let sends = 0;
    const file = { read: async () => bytes, write: async (value: string) => { writes++; bytes = value; }, remove: async () => { removes++; } };
    const queue = new OfflineQueue(file, new QueryClient());
    await queue.load();
    assert.equal(queue.getSnapshot().recoveryBlocked, true);
    assert.equal(queue.getSnapshot().pending, 0);
    assert.throws(() => queue.assertWritable(), OfflineQueueRecoveryError);
    await assert.rejects(queue.enqueue(valid), OfflineQueueRecoveryError);
    await assert.rejects(queue.discard(), OfflineQueueRecoveryError);
    await queue.flush(async () => { sends++; }, true);
    await queue.retry(async () => { sends++; });
    assert.equal(queue.getSnapshot().recoveryBlocked, true);
    assert.equal(bytes, saved);
    assert.equal(writes, 0);
    assert.equal(removes, 0);
    assert.equal(sends, 0);
    const restarted = new OfflineQueue(file, new QueryClient());
    await restarted.load();
    assert.equal(restarted.getSnapshot().recoveryBlocked, true);
  });
}

test("transient read failure blocks edits; explicit retry rereads, reapplies and replays saved operations", async () => {
  let failing = true;
  let saved = JSON.stringify([valid]);
  let writes = 0;
  const file = {
    read: async () => { if (failing) throw new Error("temporarily inaccessible"); return saved; },
    write: async (value: string) => { writes++; saved = value; },
    remove: async () => { throw new Error("must not delete recoverable changes"); },
  };
  const client = new QueryClient();
  client.setQueryData(["items", "list-1", false], [item("milk-1")]);
  const queue = new OfflineQueue(file, client);
  await queue.load();
  await assert.rejects(queue.enqueue(valid), OfflineQueueRecoveryError);
  await queue.flush(async () => { assert.fail("forced flush must not bypass recovery"); }, true);
  assert.equal(writes, 0);
  failing = false;
  const sent: string[] = [];
  await queue.retry(async (operation) => {
    assert.equal(typeof client.getQueryData<ShoppingItem[]>(["items", "list-1", false])?.[0].completedAt, "string");
    sent.push(operation.id);
  });
  assert.deepEqual(sent, ["saved-op"]);
  assert.deepEqual(JSON.parse(saved).changes, []);
  assert.deepEqual(queue.getSnapshot(), { pending: 0, syncing: false, error: null, recoveryBlocked: false, localIssue: null, uncertainChange: null });
  await queue.enqueue(change("new-op", "deleteItem", { listId: "list-1", itemId: "milk-1" }));
  assert.equal(queue.getSnapshot().pending, 1);
});

test("missing and valid empty files allow normal edits, and repeated load does not reset queued changes", async () => {
  for (const saved of [null, "[]"]) {
    const file = storage();
    if (saved !== null) await file.write(saved);
    const queue = new OfflineQueue(file, new QueryClient());
    await assert.rejects(queue.enqueue(valid), OfflineQueueRecoveryError);
    await queue.load();
    await queue.enqueue(valid);
    await queue.load();
    assert.equal(queue.getSnapshot().recoveryBlocked, false);
    assert.equal(queue.getSnapshot().pending, 1);
    await queue.flush(async (operation) => { assert.equal(operation.id, valid.id); });
    assert.deepEqual(JSON.parse((await file.read())!).changes, []);
  }
});

test("concurrent recovery retries share a read and send the queue only once", async () => {
  let reads = 0;
  let sends = 0;
  const file = {
    read: async () => { if (++reads === 1) throw new Error("read failure"); return JSON.stringify([valid]); },
    write: async () => {}, remove: async () => {},
  };
  const queue = new OfflineQueue(file, new QueryClient());
  await queue.load();
  await Promise.all([queue.retry(async () => { sends++; }), queue.retry(async () => { sends++; })]);
  assert.equal(reads, 2);
  assert.equal(sends, 1);
});

test("an administrator-repaired queue can be retried without reinstalling or discarding data", async () => {
  const file = storage();
  await file.write("not JSON");
  const queue = new OfflineQueue(file, new QueryClient());
  await queue.load();
  await file.write(JSON.stringify([valid]));
  const sent: string[] = [];
  await queue.retry(async (operation) => { sent.push(operation.id); });
  assert.deepEqual(sent, [valid.id]);
  assert.equal(queue.getSnapshot().recoveryBlocked, false);
  assert.equal(queue.getSnapshot().error, null);
});

test("all currently persisted operation shapes remain compatible with restart validation", async () => {
  const operations: QueuedChange[] = [
    change("add", "addItem", { listId: "list-1", input: { clientId: "client-offline-1", name: "Bread", category: null, quantity: "2", description: "Wholegrain", productUrl: null } }),
    valid,
    ...(["deleteItem", "archiveItem", "restoreItem"] as const).map((procedure) => change(procedure, procedure, { listId: "list-1", itemId: "milk-1" })),
    ...(["deleteArchived", "archiveCompleted"] as const).map((procedure) => change(procedure, procedure, { listId: "list-1" })),
  ];
  const file = storage();
  await file.write(JSON.stringify(operations));
  const queue = new OfflineQueue(file, new QueryClient());
  await queue.load();
  assert.equal(queue.getSnapshot().pending, operations.length);
  assert.equal(queue.getSnapshot().recoveryBlocked, false);
  const sent: QueuedChange[] = [];
  await queue.flush(async (operation) => { sent.push(operation); });
  assert.deepEqual(sent, operations);
});
