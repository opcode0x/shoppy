import * as FileSystem from "expo-file-system/legacy";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";

const root = `${FileSystem.documentDirectory}shoppy-offline/`;
const safeName = (value: string) => encodeURIComponent(value).slice(0, 180);
const fileFor = (server: string, userId: string, kind: string) => `${root}${safeName(`${userId}|${server}`)}-${kind}.json`;

async function read(file: string) {
  try { return await FileSystem.readAsStringAsync(file); }
  catch { return null; }
}
async function write(file: string, value: string) {
  await FileSystem.makeDirectoryAsync(root, { intermediates: true });
  await FileSystem.writeAsStringAsync(file, value);
}
async function remove(file: string) {
  await FileSystem.deleteAsync(file, { idempotent: true });
}

export function offlineFiles(server: string, userId: string) {
  const cache = fileFor(server, userId, "cache");
  const queue = fileFor(server, userId, "queue");
  return {
    queue: { read: () => read(queue), write: (value: string) => write(queue, value), remove: () => remove(queue) },
    persister: createAsyncStoragePersister({
      key: `shoppy-${safeName(`${userId}|${server}`)}`,
      storage: { getItem: () => read(cache), setItem: (_key, value) => write(cache, value), removeItem: () => remove(cache) },
    }),
  };
}

export async function clearOfflineFiles(server: string, userId: string) {
  const files = offlineFiles(server, userId);
  await Promise.all([files.persister.removeClient(), files.queue.remove()]);
}
