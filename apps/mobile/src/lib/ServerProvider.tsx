import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import * as SecureStore from "expo-secure-store";
import { authClient, baseURL, defaultBaseURL, normalizeServerURL, selectServer, serverStorageKey, type ServerClient } from "./api";

type ServerContextValue = { client: ServerClient; url: string; hasServer: boolean; changeServer: (input: string) => Promise<void> };
const ServerContext = createContext<ServerContextValue | null>(null);

export function ServerProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [current, setCurrent] = useState<ServerContextValue>({ client: authClient, url: baseURL, hasServer: false, changeServer });

  async function changeServer(input: string) {
    const url = normalizeServerURL(input);
    const response = await fetch(`${url}/health`, { headers: { Accept: "application/json" } });
    if (!response.ok || (await response.json().catch(() => null))?.ok !== true) throw new Error(`Cannot connect to a Shoppy server at ${url}.`);
    await SecureStore.setItemAsync(serverStorageKey, url);
    selectServer(url);
    setCurrent({ client: authClient, url: baseURL, hasServer: true, changeServer });
  }

  useEffect(() => {
    let active = true;
    SecureStore.getItemAsync(serverStorageKey).then((stored) => {
      if (!active) return;
      let hasServer = false;
      if (stored) {
        try { selectServer(normalizeServerURL(stored)); hasServer = true; } catch { selectServer(defaultBaseURL); }
      }
      setCurrent({ client: authClient, url: baseURL, hasServer, changeServer });
    }).catch(() => {}).finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);

  if (!ready) return null;
  return <ServerContext.Provider value={current}>{children}</ServerContext.Provider>;
}

export function useServer() {
  const context = useContext(ServerContext);
  if (!context) throw new Error("ServerProvider is required");
  return context;
}
