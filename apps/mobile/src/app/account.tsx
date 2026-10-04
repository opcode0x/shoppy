import { useEffect, useState } from "react";
import { ActionSheetIOS, Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { SymbolView } from "expo-symbols";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FormField } from "../components/FormField";
import { FormSheet } from "../components/FormSheet";
import { PageHeader } from "../components/PageHeader";
import { useServer } from "../lib/ServerProvider";
import { useOfflineStatus } from "../lib/OfflineDataProvider";
import { clearOfflineFiles } from "../lib/offlineStorage";
import { analyticsConfigured, loadAnalyticsConsent, setAnalyticsConsent } from "../lib/analytics";
import { usePalette } from "../ui/theme";

type ManagedKey = { id: string; name: string | null; start: string | null; expiresAt: Date | string | null; lastRequest: Date | string | null };
type KeyList = ManagedKey[];
const durations = [
  { label: "30 days", seconds: 60 * 60 * 24 * 30 },
  { label: "90 days", seconds: 60 * 60 * 24 * 90 },
  { label: "1 year", seconds: 60 * 60 * 24 * 365 },
] as const;
const dateLabel = (value: Date | string | null) => value ? new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "Never";
const errorMessage = (error: unknown) => error instanceof Error ? error.message : "Please try again.";

export default function AccountScreen() {
  const colors = usePalette();
  const { client: authClient, url: baseURL } = useServer();
  const queryClient = useQueryClient();
  const { data: session } = authClient.useSession();
  const { pending, discard } = useOfflineStatus();
  const signOut = async () => {
    try {
      const result = await authClient.signOut();
      if (result.error) throw new Error(result.error.message ?? "Could not sign out");
      if (pending) await discard();
      queryClient.clear();
      if (session?.user.id) await clearOfflineFiles(baseURL, session.user.id);
    } catch (error) { Alert.alert("Couldn't sign out", errorMessage(error)); }
  };
  const confirmSignOut = () => Alert.alert("Sign out?", pending ? `${pending} shopping change${pending === 1 ? " has" : "s have"} not synced. Signing out will discard them.` : "Saved lists on this iPhone will be removed. Your server data will remain.", [{ text: "Cancel" }, { text: "Sign out", style: "destructive", onPress: () => void signOut() }]);
  const keyQuery = ["account-api-keys", session?.user.id] as const;
  const [createVisible, setCreateVisible] = useState(false);
  const [keyName, setKeyName] = useState("");
  const [duration, setDuration] = useState<number>(durations[1].seconds);
  const [creating, setCreating] = useState(false);
  const [createdKey, setCreatedKey] = useState<{ name: string; value: string } | null>(null);
  const [renaming, setRenaming] = useState<ManagedKey | null>(null);
  const [renamedName, setRenamedName] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [analyticsEnabled, setAnalyticsEnabled] = useState(false);
  useEffect(() => { void loadAnalyticsConsent().then(setAnalyticsEnabled).catch(() => {}); }, []);
  const { data: keys = [], isPending, error, refetch } = useQuery({
    queryKey: keyQuery,
    enabled: !!session,
    queryFn: async () => {
      const all: KeyList = [];
      let offset = 0;
      while (true) {
        const result = await authClient.apiKey.list({ query: { limit: 100, offset, sortBy: "createdAt", sortDirection: "desc" } });
        if (result.error || !result.data) throw new Error(result.error?.message ?? "Couldn't load API tokens");
        all.push(...result.data.apiKeys as ManagedKey[]);
        offset += result.data.apiKeys.length;
        if (offset >= result.data.total || result.data.apiKeys.length === 0) return all;
      }
    },
  });
  const beginCreate = () => { setKeyName(""); setDuration(durations[1].seconds); setCreateVisible(true); void Haptics.selectionAsync(); };
  const createKey = async () => {
    const name = keyName.trim();
    if (!name || creating) return;
    setCreating(true);
    try {
      const result = await authClient.apiKey.create({ name, expiresIn: duration });
      if (result.error || !result.data?.key) throw new Error(result.error?.message ?? "Couldn't create token");
      setCreateVisible(false);
      setCreatedKey({ name, value: result.data.key });
      void queryClient.invalidateQueries({ queryKey: keyQuery });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) { Alert.alert("Couldn't create token", errorMessage(error)); }
    finally { setCreating(false); }
  };
  const revokeKey = async (key: ManagedKey) => {
    const previous = queryClient.getQueryData<KeyList>(keyQuery);
    queryClient.setQueryData<KeyList>(keyQuery, (current = []) => current.filter((entry) => entry.id !== key.id));
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      const result = await authClient.apiKey.delete({ keyId: key.id });
      if (result.error || !result.data?.success) throw new Error(result.error?.message ?? "Couldn't revoke token");
      void queryClient.invalidateQueries({ queryKey: keyQuery });
    } catch (error) {
      queryClient.setQueryData(keyQuery, previous);
      Alert.alert("Couldn't revoke token", errorMessage(error));
    }
  };
  const saveName = async () => {
    const name = renamedName.trim();
    const key = renaming;
    if (!key || !name || savingName) return;
    setSavingName(true);
    const previous = queryClient.getQueryData<KeyList>(keyQuery);
    queryClient.setQueryData<KeyList>(keyQuery, (current = []) => current.map((entry) => entry.id === key.id ? { ...entry, name } : entry));
    setRenaming(null);
    try {
      const result = await authClient.apiKey.update({ keyId: key.id, name });
      if (result.error || !result.data) throw new Error(result.error?.message ?? "Couldn't rename token");
      void queryClient.invalidateQueries({ queryKey: keyQuery });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      queryClient.setQueryData(keyQuery, previous);
      setRenaming(key);
      Alert.alert("Couldn't rename token", errorMessage(error));
    } finally { setSavingName(false); }
  };
  const showKeyActions = (key: ManagedKey) => {
    void Haptics.selectionAsync();
    ActionSheetIOS.showActionSheetWithOptions({ options: ["Cancel", "Rename", "Revoke token"], cancelButtonIndex: 0, destructiveButtonIndex: 2, title: key.name ?? "API token" }, (choice) => {
      if (choice === 1) { setRenamedName(key.name ?? ""); setRenaming(key); }
      if (choice === 2) Alert.alert("Revoke token?", `“${key.name ?? "API token"}” will stop working immediately.`, [{ text: "Cancel" }, { text: "Revoke", style: "destructive", onPress: () => void revokeKey(key) }]);
    });
  };
  const copyKey = async () => {
    if (!createdKey) return;
    await Clipboard.setStringAsync(createdKey.value);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    Alert.alert("Copied", "Paste the token into your MCP client and keep it private.");
  };
  return <SafeAreaView edges={["top"]} style={[styles.screen, { backgroundColor: colors.background }]}><PageHeader title="Account" /><ScrollView style={styles.screen} contentContainerStyle={styles.content}>
    <View style={styles.profile}>
      <View style={[styles.avatar, { backgroundColor: colors.accentSoft }]}><SymbolView name="person.crop.circle.fill" size={46} tintColor={colors.accent} /></View>
      <Text style={[styles.name, { color: colors.ink }]}>{session?.user.name}</Text>
      <Text style={[styles.email, { color: colors.secondary }]}>{session?.user.email}</Text>
    </View>
    <Text style={[styles.section, { color: colors.secondary }]}>SELF-HOSTED SERVER</Text>
    <View style={[styles.group, { backgroundColor: colors.surface }]}>
      <View style={styles.row}><SymbolView name="server.rack" size={19} tintColor={colors.accent} /><View style={styles.rowText}><Text style={[styles.rowTitle, { color: colors.ink }]}>Connected to</Text><Text numberOfLines={1} style={[styles.rowDetail, { color: colors.secondary }]}>{baseURL}</Text></View><View style={styles.connected} /></View>
    </View>
    <View style={styles.sectionHead}><Text style={[styles.section, styles.sectionInHead, { color: colors.secondary }]}>API TOKENS</Text><Pressable accessibilityRole="button" accessibilityLabel="Create API token" onPress={beginCreate} style={({ pressed }) => [styles.addButton, { backgroundColor: colors.accentSoft, opacity: pressed ? 0.65 : 1, transform: [{ scale: pressed ? 0.94 : 1 }] }]}><SymbolView name="plus" size={16} weight="semibold" tintColor={colors.accent} /><Text style={[styles.addLabel, { color: colors.accent }]}>New</Text></Pressable></View>
    <View style={[styles.group, { backgroundColor: colors.surface }]}>
      {isPending ? <Text style={[styles.status, { color: colors.secondary }]}>Loading tokens…</Text> : error ? <Pressable onPress={() => void refetch()} style={styles.status}><Text style={{ color: colors.destructive }}>Couldn’t load tokens. Tap to retry.</Text></Pressable> : keys.length === 0 ? <View style={styles.emptyTokens}><SymbolView name="key.horizontal" size={24} tintColor={colors.tertiary} /><Text style={[styles.emptyTitle, { color: colors.ink }]}>No API tokens</Text><Text style={[styles.emptyDetail, { color: colors.secondary }]}>Create one to connect an MCP client.</Text></View> : keys.map((key, index) => <Pressable key={key.id} accessibilityRole="button" accessibilityLabel={`Manage ${key.name ?? "API token"}`} onPress={() => showKeyActions(key)} style={({ pressed }) => [styles.tokenRow, index > 0 && { borderTopColor: colors.line, borderTopWidth: StyleSheet.hairlineWidth }, { opacity: pressed ? 0.6 : 1, backgroundColor: pressed ? colors.field : colors.surface }]}>
        <View style={[styles.tokenIcon, { backgroundColor: colors.accentSoft }]}><SymbolView name="key.horizontal" size={18} tintColor={colors.accent} /></View>
        <View style={styles.rowText}><Text style={[styles.rowTitle, { color: colors.ink }]}>{key.name ?? "API token"}</Text><Text style={[styles.rowDetail, { color: colors.secondary }]}>{key.start ? `${key.start}… · ` : ""}Expires {dateLabel(key.expiresAt)}</Text>{!!key.lastRequest && <Text style={[styles.rowDetail, { color: colors.tertiary }]}>Last used {dateLabel(key.lastRequest)}</Text>}</View>
        <SymbolView name="ellipsis" size={18} tintColor={colors.secondary} />
      </Pressable>)}
    </View>
    <Text style={[styles.help, { color: colors.secondary }]}>Tokens can access your shopping lists through the API and MCP server. A token is shown only when it is created.</Text>
    {analyticsConfigured && <>
      <Text style={[styles.section, { color: colors.secondary }]}>PRIVACY</Text>
      <View style={[styles.group, { backgroundColor: colors.surface }]}>
        <View style={styles.row}><SymbolView name="chart.bar" size={19} tintColor={colors.accent} /><View style={styles.rowText}><Text style={[styles.rowTitle, { color: colors.ink }]}>Anonymous usage analytics</Text><Text style={[styles.rowDetail, { color: colors.secondary }]}>Optional app events go to this app’s configured analytics server. No list contents or account details are sent.</Text></View><Switch value={analyticsEnabled} onValueChange={(value) => { setAnalyticsEnabled(value); void setAnalyticsConsent(value); }} trackColor={{ true: colors.accent }} /></View>
      </View>
    </>}
    <Text style={[styles.section, { color: colors.secondary }]}>ACCOUNT</Text>
    <View style={[styles.group, { backgroundColor: colors.surface }]}>
      <Pressable accessibilityRole="button" onPress={confirmSignOut} style={({ pressed }) => [styles.row, { opacity: pressed ? 0.55 : 1 }]}>
        <SymbolView name="rectangle.portrait.and.arrow.right" size={19} tintColor={colors.destructive} /><Text style={[styles.rowTitle, { color: colors.destructive }]}>Sign out</Text>
      </Pressable>
    </View>
    <Text style={[styles.note, { color: colors.tertiary }]}>Your shopping data stays on your own server.</Text>
    <FormSheet visible={createVisible} title="New API token" action="Create" canSave={!!keyName.trim()} saving={creating} onClose={() => setCreateVisible(false)} onSave={() => void createKey()}>
      <FormField label="NAME" placeholder="Gemini CLI" value={keyName} onChangeText={setKeyName} autoFocus maxLength={80} returnKeyType="done" onSubmitEditing={() => void createKey()} />
      <View><Text style={[styles.sheetLabel, { color: colors.secondary }]}>EXPIRES AFTER</Text><View style={styles.durations}>{durations.map((option) => <Pressable key={option.seconds} accessibilityRole="button" accessibilityState={{ selected: duration === option.seconds }} onPress={() => { setDuration(option.seconds); void Haptics.selectionAsync(); }} style={[styles.duration, { backgroundColor: duration === option.seconds ? colors.accent : colors.accentSoft }]}><Text style={[styles.durationText, { color: duration === option.seconds ? colors.background : colors.accent }]}>{option.label}</Text></Pressable>)}</View></View>
      <Text style={[styles.help, { color: colors.secondary }]}>Give each app its own token so you can revoke access separately.</Text>
    </FormSheet>
    <FormSheet visible={!!renaming} title="Rename token" canSave={!!renamedName.trim()} saving={savingName} onClose={() => setRenaming(null)} onSave={() => void saveName()}>
      <FormField label="NAME" value={renamedName} onChangeText={setRenamedName} autoFocus maxLength={80} returnKeyType="done" onSubmitEditing={() => void saveName()} />
    </FormSheet>
    <FormSheet visible={!!createdKey} title="Token created" action="Done" onClose={() => setCreatedKey(null)} onSave={() => setCreatedKey(null)}>
      <Text style={[styles.createdTitle, { color: colors.ink }]}>Copy this token now</Text>
      <Text style={[styles.help, { color: colors.secondary }]}>For your security, the full value for “{createdKey?.name}” won’t be shown again.</Text>
      <View style={[styles.secretBox, { backgroundColor: colors.surface, borderColor: colors.line }]}><Text selectable style={[styles.secretText, { color: colors.ink }]}>{createdKey?.value}</Text></View>
      <Pressable accessibilityRole="button" accessibilityLabel="Copy API token" onPress={() => void copyKey()} style={({ pressed }) => [styles.copyButton, { backgroundColor: colors.accent, opacity: pressed ? 0.7 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] }]}><SymbolView name="doc.on.doc" size={18} tintColor={colors.background} /><Text style={[styles.copyText, { color: colors.background }]}>Copy token</Text></Pressable>
    </FormSheet>
  </ScrollView></SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 }, content: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 40 },
  profile: { alignItems: "center", paddingTop: 20, paddingBottom: 45, gap: 5 }, avatar: { width: 90, height: 90, borderRadius: 45, alignItems: "center", justifyContent: "center", marginBottom: 12 },
  name: { fontSize: 22, fontWeight: "700", letterSpacing: -0.4 }, email: { fontSize: 15 }, section: { fontSize: 12, fontWeight: "700", letterSpacing: 1.1, marginBottom: 10, marginLeft: 5, marginTop: 18 }, sectionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 18, marginBottom: 10 }, sectionInHead: { marginTop: 0, marginBottom: 0 },
  group: { borderRadius: 17, overflow: "hidden" }, row: { minHeight: 62, flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 17 }, rowText: { flex: 1, gap: 3 }, rowTitle: { fontSize: 16, fontWeight: "600" }, rowDetail: { fontSize: 13 }, connected: { width: 9, height: 9, borderRadius: 5, backgroundColor: "#54B77A" },
  addButton: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 13, height: 34, borderRadius: 17 }, addLabel: { fontSize: 14, fontWeight: "700" },
  status: { padding: 19, fontSize: 14 }, emptyTokens: { alignItems: "center", paddingVertical: 28, gap: 6 }, emptyTitle: { fontSize: 16, fontWeight: "600", marginTop: 3 }, emptyDetail: { fontSize: 13 },
  tokenRow: { minHeight: 70, paddingHorizontal: 14, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 12 }, tokenIcon: { width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center" }, help: { fontSize: 13, lineHeight: 19, marginTop: 10 },
  sheetLabel: { fontSize: 13, fontWeight: "700", letterSpacing: 0.5, marginBottom: 10 }, durations: { flexDirection: "row", gap: 7 }, duration: { flex: 1, minHeight: 42, borderRadius: 12, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 }, durationText: { fontSize: 13, fontWeight: "600" },
  createdTitle: { fontSize: 21, fontWeight: "700", letterSpacing: -0.4 }, secretBox: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 14, padding: 16 }, secretText: { fontSize: 14, lineHeight: 21, fontFamily: "Menlo" }, copyButton: { minHeight: 52, borderRadius: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 9 }, copyText: { fontSize: 16, fontWeight: "700" },
  note: { fontSize: 13, textAlign: "center", marginTop: 28 },
});
