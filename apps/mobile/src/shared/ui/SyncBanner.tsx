import { router } from "expo-router";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import * as Network from "expo-network";
import { useOfflineStatus } from "../../lib/OfflineDataProvider";
import { usePalette } from "../design-system/theme";
import { useTranslation } from "react-i18next";
import { syncBannerState } from "../../lib/syncBannerState";
import { offlineErrorKey } from "../../lib/offlineQueueStore";
import { useQueryClient } from "@tanstack/react-query";
import type { ShoppingList } from "@shoppy/shared";

export function SyncBanner() {
  const colors = usePalette();
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const status = useOfflineStatus();
  const { pending, syncing, error, authenticationRequired, uncertainChange, retry, discard, resolveUncertain } = status;
  const network = Network.useNetworkState();
  const offline =
    network.isConnected === false || network.isInternetReachable === false || status.connectionUnavailable;
  const banner = syncBannerState(status, offline);
  if (!banner.visible) return null;
  const title = authenticationRequired ? t("sync.authRequired") : banner.attention
    ? t("sync.attention")
    : syncing
      ? t("sync.syncing", { count: pending })
      : pending
        ? t("sync.waiting", { count: pending })
        : t("sync.offline");
  const errorKey = offlineErrorKey(status);
  const context = uncertainChange ? t("sync.uncertainContext", {
    action: t(`sync.operation.${uncertainChange.procedure}`),
    list: queryClient.getQueryData<ShoppingList[]>(["lists"])?.find((list) => list.id === uncertainChange.listId)?.name ?? t("sync.unknownList"),
  }) : null;
  const message = authenticationRequired ? t("sync.authMessage") : errorKey ? t(errorKey) : error ?? (offline ? t("sync.offlineMessage") : t("sync.savedMessage"));
  const confirmResolution = (choice: "skip" | "retry") => {
    if (!uncertainChange) return;
    Alert.alert(
      t(choice === "skip" ? "sync.keepServer" : "sync.sendAgain"),
      t(choice === "skip" ? "sync.keepServerConfirm" : "sync.sendAgainConfirm"),
      [
        { text: t("common.cancel"), style: "cancel" },
        { text: t(choice === "skip" ? "sync.keepServer" : "sync.sendAgain"), style: "destructive", onPress: () => void resolveUncertain(choice, uncertainChange.id) },
      ],
    );
  };
  const details = () =>
    Alert.alert(
      title,
      context ? `${context}\n\n${message}` : message,
      [
        { text: t("common.close") },
        ...(authenticationRequired ? [{ text: t("signin.signIn"), onPress: () => router.push("/sign-in") }] : []),
        ...(banner.canRetry
          ? [{ text: t("sync.retry"), onPress: () => void retry() }]
          : []),
        ...(banner.canResolve
          ? [
              { text: t("sync.keepServer"), onPress: () => confirmResolution("skip") },
              { text: t("sync.sendAgain"), onPress: () => confirmResolution("retry") },
            ]
          : []),
        ...(banner.canDiscard
          ? [
              {
                text: t("sync.discard"),
                style: "destructive" as const,
                onPress: () =>
                  Alert.alert(
                    t("sync.discardTitle"),
                    t("sync.discardMessage"),
                    [
                      { text: t("common.cancel") },
                      {
                        text: t("sync.discard"),
                        style: "destructive",
                        onPress: () => void discard(),
                      },
                    ],
                  ),
              },
            ]
          : []),
      ],
    );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={details}
      style={[styles.banner, { backgroundColor: colors.accentSoft }]}
    >
      <View
        style={[
          styles.dot,
          { backgroundColor: banner.attention ? colors.destructive : colors.accent },
        ]}
      />
      <Text style={[styles.text, { color: colors.ink }]}>{title}</Text>
      {banner.showDetails && (
        <Text style={[styles.action, { color: colors.accent }]}>
          {t("sync.details")}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: {
    minHeight: 42,
    borderRadius: 12,
    paddingHorizontal: 13,
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },
  dot: { width: 7, height: 7, borderRadius: 4 },
  text: { flex: 1, fontSize: 13, fontWeight: "600" },
  action: { fontSize: 12, fontWeight: "600" },
});
