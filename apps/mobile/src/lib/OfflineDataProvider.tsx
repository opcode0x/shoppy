import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { AppState } from "react-native";
import * as Network from "expo-network";
import { QueryClient } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { sendQueuedOperation } from "./api";
import { OfflineQueue, getActiveQueue, setActiveQueue } from "./offlineQueueStore";
import { offlineFiles } from "./offlineStorage";

const OfflineContext = createContext<OfflineQueue | null>(null);
const maxAge = 30 * 24 * 60 * 60 * 1000;
const emptyStatus = { pending: 0, syncing: false, error: null, recoveryBlocked: false, localIssue: null, uncertainChange: null };
const subscribeToNothing = () => () => {};
const getEmptyStatus = () => emptyStatus;

function QueueEffects({ queue, children }: { queue: OfflineQueue; children: ReactNode }) {
  useEffect(() => {
    const flush = () => { void queue.flushInBackground(sendQueuedOperation); };
    const network = Network.addNetworkStateListener((state) => { if (state.isConnected && state.isInternetReachable !== false) flush(); });
    const app = AppState.addEventListener("change", (state) => { if (state === "active") flush(); });
    const retry = setInterval(() => { if (queue.hasPending() && AppState.currentState === "active") flush(); }, 15_000);
    flush();
    return () => { network.remove(); app.remove(); clearInterval(retry); if (getActiveQueue() === queue) setActiveQueue(null); };
  }, [queue]);
  return <OfflineContext.Provider value={queue}>{children}</OfflineContext.Provider>;
}

export function OfflineDataProvider({ server, userId, children }: { server: string; userId: string; children: ReactNode }) {
  const [resources] = useState(() => {
    const client = new QueryClient({ defaultOptions: { queries: { gcTime: maxAge, retry: 0 } } });
    const files = offlineFiles(server, userId);
    return { client, files, queue: new OfflineQueue(files.queue, client) };
  });
  return <PersistQueryClientProvider client={resources.client} persistOptions={{
    persister: resources.files.persister,
    maxAge,
    buster: "shoppy-offline-v1",
    dehydrateOptions: { shouldDehydrateQuery: (query) => query.state.status === "success" && ["lists", "items", "invitations", "sharing"].includes(String(query.queryKey[0])) },
  }} onSuccess={async () => { await resources.queue.load(); resources.queue.reapplyToCache(); setActiveQueue(resources.queue); void resources.queue.flushInBackground(sendQueuedOperation); }}>
    <QueueEffects queue={resources.queue}>{children}</QueueEffects>
  </PersistQueryClientProvider>;
}

export function useOfflineStatus() {
  const queue = useContext(OfflineContext);
  const status = useSyncExternalStore(queue?.subscribe ?? subscribeToNothing, queue?.getSnapshot ?? getEmptyStatus);
  return { ...status, retry: () => queue?.retry(sendQueuedOperation), discard: () => queue?.discard(), resolveUncertain: (choice: "skip" | "retry", changeId: string) => queue?.resolveUncertain(choice, sendQueuedOperation, changeId) };
}
