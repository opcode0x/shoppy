import assert from "node:assert/strict";
import test from "node:test";
import { QueryClient } from "@tanstack/react-query";
import type { ShoppingItem } from "@shoppy/shared";
import { OfflineQueue, type QueuedChange } from "./offlineQueueStore.js";

function storage() {
  let saved: string | null = null;
  return { read: async () => saved, write: async (value: string) => { saved = value; }, remove: async () => { saved = null; } };
}
const item = (id: string): ShoppingItem => ({ id, listId: "list-1", name: "Milk", category: null, description: null, quantity: null, productUrl: null, completedAt: null, archivedAt: null, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" });
const change = (id: string, procedure: QueuedChange["procedure"], input: Record<string, unknown>): QueuedChange => ({ id, procedure, listId: "list-1", input });

test("queued item changes survive a restart and replay in order", async () => {
  const file = storage();
  const before = new OfflineQueue(file, new QueryClient());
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
  assert.equal(await file.read(), "[]");
});

test("network failures preserve queued changes; server errors require an explicit retry", async () => {
  const file = storage();
  const queue = new OfflineQueue(file, new QueryClient());
  await queue.enqueue(change("op-1", "deleteItem", { listId: "list-1", itemId: "milk-1" }));
  await queue.flush(async () => { throw Object.assign(new Error("offline"), { networkFailure: true }); });
  assert.equal(queue.getSnapshot().pending, 1);
  assert.equal(queue.getSnapshot().error, null);
  await queue.flush(async () => { throw new Error("Access removed"); });
  assert.equal(queue.getSnapshot().error, "Access removed");
  let attempts = 0;
  await queue.flush(async () => { attempts++; });
  assert.equal(attempts, 0);
  await queue.flush(async () => { attempts++; }, true);
  assert.equal(attempts, 1);
  assert.equal(queue.getSnapshot().pending, 0);
});
