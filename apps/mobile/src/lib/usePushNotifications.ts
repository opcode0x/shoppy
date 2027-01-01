import { useEffect } from "react";
import { Platform } from "react-native";
import { router } from "expo-router";
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { getActiveSession } from "./mobileSessionState";
import type { ServerClient } from "./api";

Notifications.setNotificationHandler({ handleNotification: async () => ({
  shouldShowBanner: false, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false,
}) });
let registration: { token: string; cookie: string; server: string } | undefined;
export async function unregisterCurrentPushToken(client: ServerClient, serverURL: string) {
  const current = registration;
  if (!current || current.server !== serverURL) return;
  const response = await fetch(`${serverURL}/api/push-token`, { method: "DELETE", headers: { Cookie: current.cookie, "Content-Type": "application/json" }, body: JSON.stringify({ token: current.token }) });
  if (response.ok && registration === current) registration = undefined;
}

export function usePushNotifications(client: ServerClient, serverURL: string, userId?: string) {
  useEffect(() => {
    if (!userId || Platform.OS === "web" || !Device.isDevice) return;
    let disposed = false;
    let token: string | undefined;
    let cookie: string;
    const access = getActiveSession();
    if (!access || access.server !== serverURL) return;
    try { cookie = access!.capture(userId).cookie; } catch { return; }
    const open = (response: Notifications.NotificationResponse) => {
      const listId = response.notification.request.content.data?.listId;
      const kind = response.notification.request.content.data?.kind;
      if (typeof listId === "string" && kind !== "invitation") router.push({ pathname: "/list/[id]", params: { id: listId } });
      else router.push("/");
    };
    const responseSubscription = Notifications.addNotificationResponseReceivedListener(open);
    void Notifications.getLastNotificationResponseAsync().then((response) => { if (response && !disposed) open(response); });
    const register = async () => {
      if (Platform.OS === "android") await Notifications.setNotificationChannelAsync("shopping", { name: "Shopping updates", importance: Notifications.AndroidImportance.DEFAULT });
      let permission = await Notifications.getPermissionsAsync();
      if (!permission.granted && permission.canAskAgain) permission = await Notifications.requestPermissionsAsync();
      if (!permission.granted || disposed) return;
      const projectId = Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId;
      if (typeof projectId !== "string") return;
      const nextToken = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
      if (disposed) return;
      if (disposed || !access!.canSend(userId)) return;
      const response = await fetch(`${serverURL}/api/push-token`, { method: "PUT", headers: { Cookie: cookie, "Content-Type": "application/json" }, body: JSON.stringify({ token: nextToken }) });
      if (response.ok) {
        token = nextToken;
        registration = { token: nextToken, cookie, server: serverURL };
        if (disposed) void unregisterCurrentPushToken(client, serverURL).catch(() => {});
      }
    };
    void register().catch((error) => console.warn("Push registration failed", error));
    return () => {
      disposed = true;
      responseSubscription.remove();
      if (token) void fetch(`${serverURL}/api/push-token`, { method: "DELETE", headers: { Cookie: cookie, "Content-Type": "application/json" }, body: JSON.stringify({ token }) }).catch(() => {});
    };
  }, [client, serverURL, userId]);
}
