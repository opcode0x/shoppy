import assert from "node:assert/strict";
import test from "node:test";
import { QueryClient } from "@tanstack/react-query";
import { createQueueFile } from "./queueFile.js";
import { OfflineQueue, OfflineQueueRecoveryError } from "./offlineQueueStore.js";

const directory = "file:///documents/shoppy-offline/";
const path = `${directory}queue.json`;
function nativeStorage() {
  const files = new Map<string, string>();
  const fault = { stat: false, read: false, write: false, move: false };
  const fs = {
    getInfoAsync: async (file: string) => { if (fault.stat) throw Error("stat denied"); return { exists: files.has(file) }; },
    readAsStringAsync: async (file: string) => { if (fault.read || !files.has(file)) throw Error("read failed"); return files.get(file)!; },
    writeAsStringAsync: async (file: string, value: string) => {
      if (fault.write) { files.set(file, value.slice(0, 3)); throw Error("interrupted write"); }
      files.set(file, value);
    },
    makeDirectoryAsync: async () => {},
    moveAsync: async ({ from, to }: { from: string; to: string }) => {
      if (fault.move) throw Error("rename failed");
      assert.equal(files.has(from), true);
      files.set(to, files.get(from)!);
      files.delete(from);
    },
    deleteAsync: async (file: string) => { files.delete(file); },
  };
  return { files, fault, fs };
}

test("only confirmed absence is empty; native metadata and read failures reach recovery without overwrites", async () => {
  const { files, fault, fs } = nativeStorage();
  const file = createQueueFile(fs, directory, path, "android");
  assert.equal(await file.read(), null);
  files.set(path, "[]");
  for (const failure of ["stat", "read"] as const) {
    fault[failure] = true;
    await assert.rejects(file.read());
    const queue = new OfflineQueue(file, new QueryClient());
    await queue.load();
    assert.equal(queue.getSnapshot().recoveryBlocked, true);
    await assert.rejects(queue.enqueue({ id: "op", listId: "list", procedure: "deleteArchived", input: { listId: "list" } }), OfflineQueueRecoveryError);
    assert.equal(files.get(path), "[]");
    fault[failure] = false;
  }
});

for (const failure of ["write", "move"] as const) {
  test(`Android ${failure} failure preserves the previous queue for restart and a later successful write`, async () => {
    const { files, fault, fs } = nativeStorage();
    const file = createQueueFile(fs, directory, path, "android");
    const saved = '[{"id":"saved"}]';
    files.set(path, saved);
    fault[failure] = true;
    await assert.rejects(file.write("[]"));
    assert.equal(await createQueueFile(fs, directory, path, "android").read(), saved);
    fault[failure] = false;
    await file.write("[]");
    assert.equal(await file.read(), "[]");
    assert.equal(files.has(`${path}.next`), false);
  });
}

test("iOS uses its native atomic string write without the delete-before-move API", async () => {
  const { fs, files } = nativeStorage();
  const file = createQueueFile({ ...fs, moveAsync: async () => { assert.fail("iOS move deletes the old file first"); }, deleteAsync: async () => { assert.fail("must not delete before replacement"); } }, directory, path, "ios");
  files.set(path, "old");
  await file.write("[]");
  assert.equal(files.get(path), "[]");
  assert.equal(files.has(`${path}.next`), false);
});

test("an interrupted Android enqueue leaves only acknowledged offline edits available after restart", async () => {
  const { fs, files, fault } = nativeStorage();
  const file = createQueueFile(fs, directory, path, "android");
  const queue = new OfflineQueue(file, new QueryClient());
  await queue.load();
  const operation = { id: "saved", listId: "list", procedure: "deleteArchived" as const, input: { listId: "list" } };
  await queue.enqueue(operation);
  fault.write = true;
  await assert.rejects(queue.enqueue({ ...operation, id: "unsaved" }), /interrupted write/);
  assert.equal(queue.getSnapshot().pending, 1);
  assert.equal(JSON.parse(files.get(path)!).changes[0].id, "saved");
  assert.equal(files.has(`${path}.next`), true);
  const restarted = new OfflineQueue(createQueueFile(fs, directory, path, "android"), new QueryClient());
  await restarted.load();
  assert.equal(restarted.getSnapshot().recoveryBlocked, false);
  fault.write = false;
  const sent: string[] = [];
  await restarted.flush(async (change) => { sent.push(change.id); });
  assert.deepEqual(sent, ["saved"]);
  assert.deepEqual(JSON.parse((await file.read())!).changes, []);
});
