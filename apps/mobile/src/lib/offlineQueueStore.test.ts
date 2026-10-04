import assert from "node:assert/strict";
import test from "node:test";
import { QueryClient } from "@tanstack/react-query";
import type { ShoppingItem } from "@shoppy/shared";
import { OfflineQueue, type QueuedChange } from "./offlineQueueStore.js";

function storage() {
  let saved: string | null = null;
  return { read: async () => saved, write: async (value: string) => { saved = value; }, remove: async () => { saved = null; } };
}
const item = (id: string): ShoppingItem => ({ id, listId: "list-1", name: "Milk", category: null, quantity: null, completedAt: null, archivedAt: null, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" });
const change = (id: string, method: string, path: string, body?: unknown): QueuedChange => ({ id, method, path, listId: "list-1", body: body === undefined ? undefined : JSON.stringify(body) });

test("queued item changes survive a restart and replay in order", async () => {
  const file = storage();
  const before = new OfflineQueue(file, new QueryClient());
  await before.enqueue(change("op-1", "POST", "/api/lists/list-1/items", { clientId: "client-1", name: "Bread" }));
  await before.enqueue(change("op-2", "PATCH", "/api/lists/list-1/items/client-1", { completed: true }));
  const cache = new QueryClient();
  cache.setQueryData<ShoppingItem[]>(["items", "list-1", false], [item("milk-1")]);
  cache.setQueryData<ShoppingItem[]>(["items", "list-1", true], []);
  const after = new OfflineQueue(file, cache);
  await after.load();
  after.reapplyToCache();
  assert.equal(after.getSnapshot().pending, 2);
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
  await queue.enqueue(change("op-1", "DELETE", "/api/lists/list-1/items/milk-1"));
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
