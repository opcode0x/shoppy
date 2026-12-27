import { useEffect } from "react";
import { AppState } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import EventSource from "react-native-sse";
import { sendQueuedOperation, type ServerClient } from "./api";
import { getActiveQueue } from "./offlineQueueStore";

type ShoppingChange = { listId?: string };

export function useLiveChanges(client: ServerClient, serverURL: string, userId?: string) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!userId) return;
    let disposed = false;
    let stream: EventSource | undefined;
    let suspended = AppState.currentState === "background" || AppState.currentState === "inactive";
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    const pendingLists = new Set<string>();
    let refreshAll = false;

    const refresh = () => {
      refreshTimer = undefined;
      void queryClient.invalidateQueries({ queryKey: ["lists"] });
      void queryClient.invalidateQueries({ queryKey: ["invitations"] });
      if (refreshAll) {
        void queryClient.invalidateQueries({ queryKey: ["items"] });
        void queryClient.invalidateQueries({ queryKey: ["sharing"] });
      } else {
        for (const listId of pendingLists) {
          void queryClient.invalidateQueries({ queryKey: ["items", listId] });
          void queryClient.invalidateQueries({ queryKey: ["sharing", listId] });
        }
      }
      pendingLists.clear();
      refreshAll = false;
    };
    const scheduleRefresh = (listId?: string) => {
      if (listId) pendingLists.add(listId);
      else refreshAll = true;
      if (!refreshTimer) refreshTimer = setTimeout(refresh, 100);
    };

    void client.getCookie().then((cookie) => {
      if (disposed || !cookie) return;
      stream = new EventSource(`${serverURL}/api/events`, {
        headers: { Cookie: cookie },
        timeoutBeforeConnection: 0,
        pollingInterval: 3_000,
      });
      stream.addEventListener("open", () => { void getActiveQueue()?.flushInBackground(sendQueuedOperation); scheduleRefresh(); });
      stream.addEventListener("message", (event) => {
        try {
          const change = JSON.parse(event.data ?? "") as ShoppingChange;
          scheduleRefresh(change.listId);
        } catch { scheduleRefresh(); }
      });
      if (suspended) stream.close();
    }).catch(() => {});

    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        if (suspended) stream?.open();
        suspended = false;
        scheduleRefresh();
      } else if (!suspended) {
        suspended = true;
        stream?.close();
      }
    });
    return () => {
      disposed = true;
      appState.remove();
      stream?.close();
      if (refreshTimer) clearTimeout(refreshTimer);
    };
  }, [client, queryClient, serverURL, userId]);
}
