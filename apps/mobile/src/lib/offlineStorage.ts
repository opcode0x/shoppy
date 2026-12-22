import * as FileSystem from "expo-file-system/legacy";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import { Platform } from "react-native";
import { createQueueFile } from "./queueFile";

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
    queue: createQueueFile(FileSystem, root, queue, Platform.OS),
    persister: createAsyncStoragePersister({
      key: `shoppy-${safeName(`${userId}|${server}`)}`,
      storage: { getItem: () => read(cache), setItem: (_key, value) => write(cache, value), removeItem: () => remove(cache) },
    }),
  };
}

export async function clearOfflineFiles(server: string, userId: string, preserveQueue = false) {
  const files = offlineFiles(server, userId);
  await files.persister.removeClient();
  if (!preserveQueue) await files.queue.remove();
}
