import * as SecureStore from "expo-secure-store";
import Constants from "expo-constants";
import Aptabase, { trackEvent } from "@aptabase/react-native";

const consentKey = "shoppy_analytics_consent";
const appKey = process.env.EXPO_PUBLIC_APTABASE_KEY?.trim();
const host = process.env.EXPO_PUBLIC_APTABASE_HOST?.trim();
export const analyticsConfigured = !!appKey && (!appKey.startsWith("A-SH-") || !!host);
let enabled = false;
let started = false;

function start() {
  if (!analyticsConfigured || !enabled || started) return;
  Aptabase.init(appKey!, { ...(host ? { host } : {}), appVersion: Constants.expoConfig?.version ?? "unknown" });
  started = true;
  trackEvent("app_opened");
}

export async function loadAnalyticsConsent() {
  enabled = (await SecureStore.getItemAsync(consentKey)) === "enabled";
  start();
  return enabled;
}

export async function setAnalyticsConsent(value: boolean) {
  enabled = value;
  await SecureStore.setItemAsync(consentKey, value ? "enabled" : "disabled");
  if (value) start();
  else if (started) { Aptabase.dispose(); started = false; }
}

export function recordAppEvent(name: string) {
  if (enabled && started) trackEvent(name);
}
