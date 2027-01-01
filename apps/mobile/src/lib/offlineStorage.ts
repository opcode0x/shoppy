import * as FileSystem from "expo-file-system/legacy";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import { Platform } from "react-native";
import { offlineScope } from "./offlineScope";
import { createQueueFile } from "./queueFile";

const root = `${FileSystem.documentDirectory}shoppy-offline/`;

async function read(file: string) {
  try { return await FileSystem.readAsStringAsync(file); }
  catch { return null; }
}
async function write(file: string, value: string) {
  await FileSystem.makeDirectoryAsync(file.slice(0, file.lastIndexOf("/") + 1), { intermediates: true });
  await FileSystem.writeAsStringAsync(file, value);
}
async function remove(file: string) {
  await FileSystem.deleteAsync(file, { idempotent: true });
}

export function offlineFiles(server: string, userId: string) {
  const scope = offlineScope(server, userId);
  const cache = `${root}${scope.cache}`;
  const queueFile = createQueueFile(FileSystem, `${root}${scope.directory}`, `${root}${scope.queue}`, Platform.OS);
  return {
    queue: { ...queueFile, read: async () => {
      const saved = await queueFile.read();
      // A legacy truncated path has no reliable owner. Preserve it for recovery instead of
      // attributing another account/server's operations to this scope or overwriting them.
      if (saved === null && scope.legacyQueue && (await FileSystem.getInfoAsync(`${root}${scope.legacyQueue}`)).exists) throw new Error("Legacy queue owner is ambiguous");
      return saved;
    } },
    persister: createAsyncStoragePersister({
      key: `shoppy-${scope.key}`,
      storage: { getItem: () => read(cache), setItem: (_key, value) => write(cache, value), removeItem: () => remove(cache) },
    }),
  };
}

export async function clearOfflineFiles(server: string, userId: string, preserveQueue = false) {
  const files = offlineFiles(server, userId);
  await files.persister.removeClient();
  if (!preserveQueue) await files.queue.remove();
}
