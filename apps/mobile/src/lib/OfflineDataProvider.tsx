import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { AppState } from "react-native";
import { QueryClient } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { sendQueuedOperation } from "./api";
import { OfflineQueue, getActiveQueue, setActiveQueue } from "./offlineQueueStore";
import { offlineCachePolicy } from "./offlineCachePolicy";
import { offlineFiles } from "./offlineStorage";
import { useMobileSession } from "./MobileSessionProvider";
import { bindQueue } from "./queueAccess";
import { getActiveSession } from "./mobileSessionState";

const OfflineContext = createContext<{ queue: OfflineQueue; send: typeof sendQueuedOperation } | null>(null);
// Local shopping data is retained until explicit removal; server credential expiry is independent.
const maxAge = Infinity;
const emptyStatus = { pending: 0, syncing: false, error: null, recoveryBlocked: false, localIssue: null, uncertainChange: null };
const subscribeToNothing = () => () => {};
const getEmptyStatus = () => emptyStatus;

function QueueEffects({ queue, send, userId, children }: { queue: OfflineQueue; send: typeof sendQueuedOperation; userId: string; children: ReactNode }) {
  const { authenticated, access } = useMobileSession();
  useEffect(() => {
    const flush = () => { if (access.canSend(userId)) void queue.flushInBackground(send); };
    const app = AppState.addEventListener("change", (state) => { if (state === "active") flush(); });
    const retry = setInterval(() => { if (queue.hasPending() && AppState.currentState === "active") flush(); }, 15_000);
    flush();
    return () => { app.remove(); clearInterval(retry); };
  }, [queue, send, access, userId, authenticated]);
  useEffect(() => () => { if (getActiveQueue() === queue) setActiveQueue(null); }, [queue]);
  return <OfflineContext.Provider value={{ queue, send }}>{children}</OfflineContext.Provider>;
}

export function OfflineDataProvider({ server, userId, children }: { server: string; userId: string; children: ReactNode }) {
  const { access, authenticated } = useMobileSession();
  const [resources] = useState(() => {
    const client = new QueryClient({ defaultOptions: { queries: { gcTime: maxAge, retry: 0, enabled: () => access.canSend(userId) } } });
    const files = offlineFiles(server, userId);
    const queue = new OfflineQueue(files.queue, client);
    const owner = bindQueue(queue, access, userId);
    return { client, files, queue, send: (change: Parameters<typeof sendQueuedOperation>[0]) => sendQueuedOperation(change, owner) };
  });
  useEffect(() => { if (authenticated) void resources.client.invalidateQueries(); }, [authenticated, resources]);
  return <PersistQueryClientProvider client={resources.client} persistOptions={{
    persister: resources.files.persister,
    ...offlineCachePolicy,
  }} onSuccess={async () => {
    await resources.queue.load();
    if (getActiveSession() !== access || access.getSnapshot().identity?.id !== userId) return;
    resources.queue.reapplyToCache();
    setActiveQueue(resources.queue);
    if (access.canSend(userId)) void resources.queue.flushInBackground(resources.send);
  }}>
    <QueueEffects queue={resources.queue} send={resources.send} userId={userId}>{children}</QueueEffects>
  </PersistQueryClientProvider>;
}

export function useOfflineStatus() {
  const context = useContext(OfflineContext);
  const queue = context?.queue;
  const { authenticationRequired, connectionUnavailable } = useMobileSession();
  const status = useSyncExternalStore(queue?.subscribe ?? subscribeToNothing, queue?.getSnapshot ?? getEmptyStatus);
  return { ...status, authenticationRequired, connectionUnavailable, retry: () => context && queue?.retry(context.send), discard: () => queue?.discard(), resolveUncertain: (choice: "skip" | "retry", changeId: string) => context && queue?.resolveUncertain(choice, context.send, changeId) };
}
