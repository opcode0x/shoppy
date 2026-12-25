import assert from "node:assert/strict";
import test from "node:test";
import { QueryClient } from "@tanstack/react-query";
import { OfflineQueue, type QueuedChange } from "./offlineQueueStore.js";
import { confirmedMutationRejection, mutateWithQueue, sendWhenReachable } from "./queuedMutation.js";

const change: QueuedChange = { id: "online", listId: "list", procedure: "archiveCompleted", input: { listId: "list" } };
function storage() {
  let bytes: string | null = null;
  return { read: async () => bytes, write: async (value: string) => { bytes = value; }, remove: async () => { bytes = null; } };
}

for (const state of [{ isConnected: false }, { isConnected: true, isInternetReachable: false }]) {
  test(`known offline status ${JSON.stringify(state)} queues without marking an ambiguous online attempt`, async () => {
    const file = storage();
    const queue = new OfflineQueue(file, new QueryClient());
    await queue.load();
    const result = await mutateWithQueue(queue, change, () => sendWhenReachable(async () => state, async () => { assert.fail("transport must not run while known offline"); }), () => "saved locally");
    assert.equal(result, "saved locally");
    assert.equal(queue.getSnapshot().localIssue, null);
    assert.equal(queue.getSnapshot().pending, 1);
    assert.equal(JSON.parse((await file.read())!).inFlight, null);
    const restarted = new OfflineQueue(file, new QueryClient());
    await restarted.load();
    let sends = 0;
    await restarted.flush(async () => { sends++; });
    assert.equal(sends, 1);
  });
}

for (const unavailableNetworkInfo of [false, true]) {
  test(`unknown request outcome remains uncertain when network metadata lookup fails: ${unavailableNetworkInfo}`, async () => {
    const file = storage();
    const queue = new OfflineQueue(file, new QueryClient());
    await queue.load();
    let calls = 0;
    await mutateWithQueue(queue, change, () => sendWhenReachable(async () => {
      if (unavailableNetworkInfo) throw Error("metadata unavailable");
      return { isConnected: true };
    }, async () => { calls++; throw Object.assign(Error("fetch lost response"), { networkFailure: true }); }), () => "uncertain");
    assert.equal(calls, 1);
    assert.equal(queue.getSnapshot().localIssue, "uncertain");
    assert.equal(JSON.parse((await file.read())!).inFlight, change.id);
    const restarted = new OfflineQueue(file, new QueryClient());
    await restarted.load();
    await restarted.flush(async () => { assert.fail("lost responses cannot become automatic replay"); }, true);
    assert.equal(restarted.getSnapshot().uncertainChange?.id, change.id);
  });
}

test("an existing pending queue preserves operation order instead of starting another direct request", async () => {
  const queue = new OfflineQueue(storage(), new QueryClient());
  await queue.load();
  await queue.enqueue({ ...change, id: "earlier" });
  await mutateWithQueue(queue, change, async () => { assert.fail("must queue behind earlier changes"); }, () => "saved");
  const sent: string[] = [];
  await queue.flush(async (operation) => { sent.push(operation.id); });
  assert.deepEqual(sent, ["earlier", "online"]);
});

test("successful direct requests retain their server result; rejection without a queue cannot pretend to save locally", async () => {
  const queue = new OfflineQueue(storage(), new QueryClient());
  await queue.load();
  assert.equal(await mutateWithQueue(queue, change, async () => "server result", () => "local fallback"), "server result");
  assert.equal(queue.getSnapshot().pending, 0);
  const failure = Object.assign(Error("offline"), { networkFailure: true, definitelyNotSent: true });
  await assert.rejects(mutateWithQueue(null, change, async () => { throw failure; }, () => "must not return"), (error) => error === failure);
});

test("only confirmed pre-mutation rejections are safe; post-write item rereads and server failures remain ambiguous", () => {
  for (const procedure of ["updateItem", "archiveItem", "restoreItem"] as const) {
    assert.equal(confirmedMutationRejection(procedure, 404), false);
  }
  for (const procedure of ["addItem", "deleteItem", "deleteArchived", "archiveCompleted"] as const) {
    assert.equal(confirmedMutationRejection(procedure, 404), true);
  }
  for (const status of [undefined, 408, 500, 502, 504]) {
    assert.equal(confirmedMutationRejection("archiveCompleted", status), false);
  }
  assert.equal(confirmedMutationRejection("archiveCompleted", 401), true);
  assert.equal(confirmedMutationRejection("archiveCompleted", 429), true);
});
