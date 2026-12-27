import { createContext, useCallback, useContext, useEffect, useState, useRef, useSyncExternalStore, type ReactNode } from "react";
import { AppState } from "react-native";
import * as Network from "expo-network";
import * as SecureStore from "expo-secure-store";
import { useServer } from "./ServerProvider";
import { MobileSessionState, getActiveSession, readLocalIdentity, setActiveSession } from "./mobileSessionState";
import { defaultBaseURL, storagePrefix } from "./api";
import { useTranslation } from "react-i18next";

const SessionContext = createContext<{
  access: MobileSessionState;
  refresh: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  authBusy: boolean;
} | null>(null);

export function MobileSessionProvider({ children }: { children: ReactNode }) {
  const { client, url } = useServer();
  const { t } = useTranslation();
  const [access] = useState(() => {
    const prefix = storagePrefix(url);
    return new MobileSessionState(url, { read: () => readLocalIdentity(SecureStore.getItemAsync, prefix), write: (value) => SecureStore.setItemAsync(`${prefix}_local_identity`, value) });
  });
  const [ready, setReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const loaded = useRef(false);
  const signingIn = useRef(false);
  const checking = useRef<Promise<void> | null>(null);
  const refresh = useCallback(async (expectedUserId?: string) => {
    if (!loaded.current || signingIn.current || url === defaultBaseURL) return;
    if (checking.current) return checking.current;
    const task = access.check(async () => {
      const result = await client.getSession({ query: { disableCookieCache: true } });
      return { data: result.data, error: result.error, cookie: result.error ? "" : await client.getCookie() };
    }, expectedUserId).catch(() => { /* Connectivity failure leaves local identity and shopping data intact. */ });
    checking.current = task;
    try { await task; } finally { if (checking.current === task) checking.current = null; }
  }, [access, client, url]);
  const signIn = async (email: string, password: string) => {
    if (signingIn.current) throw new Error(t("signin.authBusy"));
    signingIn.current = true;
    setAuthBusy(true);
    access.beginSignIn();
    let expectedUserId: string;
    try {
      // Settle an older session response before it could overwrite the newly signed-in cookie.
      if (checking.current) await checking.current;
      const result = await client.signIn.email({ email, password });
      if (result.error) throw new Error(result.error.message);
      if (!result.data) throw new Error(t("signin.verifyError"));
      expectedUserId = result.data.user.id;
      access.allowSignIn();
      signingIn.current = false;
      await refresh(expectedUserId);
      if (!access.canSend(expectedUserId)) throw new Error(t("signin.verifyError"));
    } finally { signingIn.current = false; setAuthBusy(false); }
  };
  const signOut = async () => {
    if (signingIn.current) throw new Error(t("signin.authBusy"));
    signingIn.current = true;
    setAuthBusy(true);
    try {
      access.suspend();
      if (checking.current) await checking.current;
      await access.forget();
      // Local logout succeeds offline. Expo clears cookies before sending the revocation request.
      await client.signOut().catch(() => {});
    } finally { signingIn.current = false; setAuthBusy(false); }
  };
  useEffect(() => {
    let active = true;
    access.activate();
    setActiveSession(access);
    void access.load().then(() => {
      if (active) { loaded.current = true; setReady(true); void refresh(); }
    });
    const app = AppState.addEventListener("change", (state) => { if (state === "active") void refresh(); });
    const network = Network.addNetworkStateListener((state) => { if (state.isConnected && state.isInternetReachable !== false) void refresh(); });
    // No requests run in the background. Resume/connectivity events also request an eligible renewal.
    const timer = setInterval(() => { if (AppState.currentState === "active") void refresh(); }, 60_000);
    let expiryTimer: ReturnType<typeof setTimeout> | undefined;
    const scheduleExpiry = () => {
      if (expiryTimer) clearTimeout(expiryTimer);
      const remaining = access.expiresIn();
      if (remaining > 0) expiryTimer = setTimeout(scheduleExpiry, Math.min(remaining, 2_147_483_647));
      else if (access.getSnapshot().authenticated) access.requireAuthentication();
    };
    const unsubscribe = access.subscribe(scheduleExpiry);
    return () => {
      active = false; loaded.current = false;
      unsubscribe(); if (expiryTimer) clearTimeout(expiryTimer);
      access.dispose(); if (getActiveSession() === access) setActiveSession(null);
      app.remove(); network.remove(); clearInterval(timer);
    };
  }, [access, refresh]);
  if (!ready) return null;
  return <SessionContext.Provider value={{ access, refresh, signIn, signOut, authBusy }}>{children}</SessionContext.Provider>;
}
export function useMobileSession() {
  const context = useContext(SessionContext);
  if (!context) throw new Error("MobileSessionProvider is required");
  const snapshot = useSyncExternalStore(context.access.subscribe, context.access.getSnapshot);
  return { ...snapshot, ...context };
}
