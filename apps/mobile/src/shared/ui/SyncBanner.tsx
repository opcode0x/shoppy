import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import * as Network from "expo-network";
import { useOfflineStatus } from "../../lib/OfflineDataProvider";
import { usePalette } from "../design-system/theme";
import { useTranslation } from "react-i18next";
import { syncBannerState } from "../../lib/syncBannerState";

export function SyncBanner() {
  const colors = usePalette();
  const { t } = useTranslation();
  const status = useOfflineStatus();
  const { pending, syncing, error, recoveryBlocked, retry, discard } = status;
  const network = Network.useNetworkState();
  const offline =
    network.isConnected === false || network.isInternetReachable === false;
  const banner = syncBannerState(status, offline);
  if (!banner.visible) return null;
  const title = banner.attention
    ? t("sync.attention")
    : syncing
      ? t("sync.syncing", { count: pending })
      : pending
        ? t("sync.waiting", { count: pending })
        : t("sync.offline");
  const details = () =>
    Alert.alert(
      title,
      recoveryBlocked ? t("sync.recoveryError") : error ?? (offline ? t("sync.offlineMessage") : t("sync.savedMessage")),
      [
        { text: t("common.close") },
        ...(banner.canRetry
          ? [{ text: t("sync.retry"), onPress: () => void retry() }]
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
