import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import * as Network from "expo-network";
import { useOfflineStatus } from "../lib/OfflineDataProvider";
import { usePalette } from "../ui/theme";

export function SyncBanner() {
  const colors = usePalette();
  const { pending, syncing, error, retry, discard } = useOfflineStatus();
  const network = Network.useNetworkState();
  const offline = network.isConnected === false || network.isInternetReachable === false;
  if (!pending && !offline) return null;
  const title = error ? "Sync needs attention" : syncing ? `Syncing ${pending} change${pending === 1 ? "" : "s"}…` : pending ? `${pending} change${pending === 1 ? "" : "s"} waiting to sync` : "Offline · showing saved lists";
  const details = () => Alert.alert(title, error ?? (offline ? "Your shopping changes are saved on this iPhone and will sync when the server is reachable." : "Your shopping changes are saved on this iPhone."), [
    { text: "Close" },
    ...(pending ? [{ text: "Retry now", onPress: () => void retry() }] : []),
    ...(error && pending ? [{ text: "Discard changes", style: "destructive" as const, onPress: () => Alert.alert("Discard unsynced changes?", "Changes that have not reached the server will be lost.", [{ text: "Cancel" }, { text: "Discard", style: "destructive", onPress: () => void discard() }]) }] : []),
  ]);
  return <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={details} style={[styles.banner, { backgroundColor: colors.accentSoft }]}>
    <View style={[styles.dot, { backgroundColor: error ? colors.destructive : colors.accent }]} />
    <Text style={[styles.text, { color: colors.ink }]}>{title}</Text>
    {pending > 0 && <Text style={[styles.action, { color: colors.accent }]}>Details</Text>}
  </Pressable>;
}

const styles = StyleSheet.create({
  banner: { minHeight: 42, borderRadius: 12, paddingHorizontal: 13, marginTop: 12, flexDirection: "row", alignItems: "center", gap: 9 },
  dot: { width: 7, height: 7, borderRadius: 4 }, text: { flex: 1, fontSize: 13, fontWeight: "600" }, action: { fontSize: 12, fontWeight: "700" },
});
