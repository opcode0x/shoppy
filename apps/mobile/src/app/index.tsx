import { useRef, useState } from "react";
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { SymbolView } from "expo-symbols";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ListInvitation, ShoppingList } from "@shoppy/shared";
import { StyledAction } from "../components/StyledAction";
import { FormField } from "../components/FormField";
import { FormSheet } from "../components/FormSheet";
import { SyncBanner } from "../components/SyncBanner";
import { api } from "../lib/api";
import { PressScale } from "../ui/PressScale";
import { usePalette } from "../ui/theme";

export default function ListsScreen() {
  const colors = usePalette();
  const queryClient = useQueryClient();
  const { data = [], isPending, error, refetch } = useQuery({ queryKey: ["lists"], queryFn: api.lists, refetchInterval: 60_000 });
  const { data: invitations = [], refetch: refetchInvitations } = useQuery({ queryKey: ["invitations"], queryFn: api.invitations, refetchInterval: 60_000 });
  const pendingInvitations = useRef(new Set<string>());
  const [sheet, setSheet] = useState(false);
  const [name, setName] = useState("");
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const pullToRefresh = async () => {
    setManualRefreshing(true);
    try { await Promise.all([refetch(), refetchInvitations()]); } finally { setManualRefreshing(false); }
  };
  const acceptInvitation = async (invitation: ListInvitation) => {
    if (pendingInvitations.current.has(invitation.id)) return;
    pendingInvitations.current.add(invitation.id);
    await queryClient.cancelQueries({ queryKey: ["invitations"] });
    queryClient.setQueryData<ListInvitation[]>(["invitations"], (current = []) => current.filter((entry) => entry.id !== invitation.id));
    void Haptics.selectionAsync();
    try {
      const list = await api.acceptInvitation(invitation.id);
      queryClient.setQueryData<ShoppingList[]>(["lists"], (current = []) => current.some((entry) => entry.id === list.id) ? current : [list, ...current]);
      void queryClient.invalidateQueries({ queryKey: ["lists"] });
      router.push(`/list/${list.id}`);
    } catch (error) {
      queryClient.setQueryData<ListInvitation[]>(["invitations"], (current = []) => [invitation, ...current]);
      Alert.alert("Couldn't join list", error instanceof Error ? error.message : "Please try again.");
    } finally { pendingInvitations.current.delete(invitation.id); void queryClient.invalidateQueries({ queryKey: ["invitations"] }); }
  };
  const declineInvitation = async (invitation: ListInvitation) => {
    if (pendingInvitations.current.has(invitation.id)) return;
    pendingInvitations.current.add(invitation.id);
    await queryClient.cancelQueries({ queryKey: ["invitations"] });
    queryClient.setQueryData<ListInvitation[]>(["invitations"], (current = []) => current.filter((entry) => entry.id !== invitation.id));
    void Haptics.selectionAsync();
    try { await api.declineInvitation(invitation.id); }
    catch (error) {
      queryClient.setQueryData<ListInvitation[]>(["invitations"], (current = []) => [invitation, ...current]);
      Alert.alert("Couldn't decline invitation", error instanceof Error ? error.message : "Please try again.");
    } finally { pendingInvitations.current.delete(invitation.id); void queryClient.invalidateQueries({ queryKey: ["invitations"] }); }
  };
  const create = useMutation({
    mutationFn: (listName: string) => api.createList(listName),
    onMutate: async (listName) => {
      await queryClient.cancelQueries({ queryKey: ["lists"] });
      const tempId = `pending-${Date.now()}`;
      const date = new Date().toISOString();
      queryClient.setQueryData<ShoppingList[]>(["lists"], (current = []) => [{ id: tempId, ownerId: "", role: "owner", name: listName, createdAt: date, updatedAt: date }, ...current]);
      setSheet(false);
      setName("");
      return { tempId, listName };
    },
    onSuccess: (list, _name, context) => {
      queryClient.setQueryData<ShoppingList[]>(["lists"], (current = []) => current.map((entry) => entry.id === context.tempId ? list : entry));
      router.push(`/list/${list.id}`);
    },
    onError: (error, _name, context) => {
      queryClient.setQueryData<ShoppingList[]>(["lists"], (current = []) => current.filter((entry) => entry.id !== context?.tempId));
      setName(context?.listName ?? "");
      setSheet(true);
      Alert.alert("Couldn't create list", error.message);
    },
  });

  return <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]} edges={["top"]}>
    <FlatList data={data} keyExtractor={(item) => item.id} onRefresh={() => void pullToRefresh()} refreshing={manualRefreshing}
      contentContainerStyle={styles.content}
      ListHeaderComponent={<>
        <View style={styles.header}>
          <View style={styles.headerText}><Text style={[styles.eyebrow, { color: colors.accent }]}>SHOPPY</Text><Text style={[styles.title, { color: colors.ink }]}>Lists</Text></View>
          <View style={styles.headerActions}>
            <Pressable accessibilityRole="button" accessibilityLabel="Account" onPress={() => router.push("/account")} style={({ pressed }) => [styles.accountButton, { opacity: pressed ? 0.55 : 1 }]}>
              <SymbolView name="person.crop.circle" size={27} tintColor={colors.accent} />
            </Pressable>
            <StyledAction symbol="plus" label="Create shopping list" onPress={() => setSheet(true)} />
          </View>
        </View>
        <Text style={[styles.subtitle, { color: colors.secondary }]}>A little less to remember.</Text>
        <SyncBanner />
        {invitations.length > 0 && <View style={styles.invitations}><Text style={[styles.sectionLabel, { color: colors.secondary }]}>INVITATIONS · {invitations.length}</Text>{invitations.map((invitation) => <View key={invitation.id} style={[styles.invitationCard, { backgroundColor: colors.accentSoft }]}><View style={styles.invitationTop}><SymbolView name="person.2.fill" size={20} tintColor={colors.accent} /><View style={styles.rowText}><Text style={[styles.invitationTitle, { color: colors.ink }]}>{invitation.listName}</Text><Text style={[styles.rowDetail, { color: colors.secondary }]}>{invitation.invitedByName} invited you to shop together</Text></View></View><View style={styles.invitationActions}><Pressable accessibilityRole="button" accessibilityLabel={`Decline invitation to ${invitation.listName}`} onPress={() => void declineInvitation(invitation)} style={({ pressed }) => [styles.invitationButton, { opacity: pressed ? 0.55 : 1 }]}><Text style={[styles.invitationSecondary, { color: colors.secondary }]}>Decline</Text></Pressable><Pressable accessibilityRole="button" accessibilityLabel={`Join ${invitation.listName}`} onPress={() => void acceptInvitation(invitation)} style={({ pressed }) => [styles.invitationButton, styles.joinButton, { backgroundColor: colors.accent, opacity: pressed ? 0.7 : 1 }]}><Text style={[styles.invitationPrimary, { color: colors.background }]}>Join list</Text></Pressable></View></View>)}</View>}
        {!isPending && data.length > 0 && <Text style={[styles.sectionLabel, { color: colors.secondary }]}>{data.length === 1 ? "YOUR LIST" : `YOUR LISTS · ${data.length}`}</Text>}
      </>}
      ListEmptyComponent={isPending ? <View style={styles.empty}><Text style={[styles.emptyTitle, { color: colors.ink }]}>Loading your lists…</Text></View>
        : error ? <View style={styles.empty}><Text style={[styles.emptyTitle, { color: colors.ink }]}>Couldn't load lists</Text><Text style={[styles.emptyBody, { color: colors.secondary }]}>{error.message}</Text><Pressable onPress={() => refetch()}><Text style={[styles.retry, { color: colors.accent }]}>Try again</Text></Pressable></View>
        : <View style={styles.empty}><View style={[styles.emptyIcon, { backgroundColor: colors.accentSoft }]}><SymbolView name="basket" size={38} tintColor={colors.accent} /></View><Text style={[styles.emptyTitle, { color: colors.ink }]}>Your first list starts here</Text><Text style={[styles.emptyBody, { color: colors.secondary }]}>Keep groceries, errands, and everything else in one easy place.</Text><PressScale onPress={() => setSheet(true)} style={[styles.emptyButton, { backgroundColor: colors.accent }]}><Text style={[styles.emptyButtonText, { color: colors.background }]}>Create a list</Text></PressScale></View>}
      renderItem={({ item, index }) => <PressScale onPress={() => { if (!item.id.startsWith("pending-")) router.push(`/list/${item.id}`); }} style={[styles.row, { backgroundColor: colors.surface, borderBottomColor: colors.line, borderBottomWidth: index === data.length - 1 ? 0 : StyleSheet.hairlineWidth, borderTopLeftRadius: index === 0 ? 18 : 0, borderTopRightRadius: index === 0 ? 18 : 0, borderBottomLeftRadius: index === data.length - 1 ? 18 : 0, borderBottomRightRadius: index === data.length - 1 ? 18 : 0 }]} accessibilityLabel={`Open ${item.name}`}>
        <View style={styles.rowInner}>
          <View style={[styles.rowIcon, { backgroundColor: colors.accentSoft }]}><SymbolView name="list.bullet" size={22} tintColor={colors.accent} /></View>
          <View style={styles.rowText}><Text numberOfLines={1} style={[styles.rowTitle, { color: colors.ink }]}>{item.name}</Text><Text style={[styles.rowDetail, { color: colors.secondary }]}>{item.id.startsWith("pending-") ? "Creating…" : `${item.role === "member" ? "Shared with you · " : ""}Updated ${new Date(item.updatedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`}</Text></View>
          <SymbolView name="chevron.right" size={14} weight="semibold" tintColor={colors.tertiary} />
        </View>
      </PressScale>} />
    <FormSheet visible={sheet} title="New list" action="Create" canSave={!!name.trim() && !create.isPending} saving={create.isPending} onClose={() => setSheet(false)} onSave={() => create.mutate(name.trim())}>
      <FormField label="LIST NAME" placeholder="Groceries" value={name} onChangeText={setName} autoFocus maxLength={100} returnKeyType="done" onSubmitEditing={() => { if (name.trim() && !create.isPending) create.mutate(name.trim()); }} />
      <Text style={[styles.hint, { color: colors.secondary }]}>Give this list a name you’ll recognize at a glance.</Text>
    </FormSheet>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 }, content: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 40, flexGrow: 1 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" }, headerText: { gap: 2 }, headerActions: { flexDirection: "row", alignItems: "center", gap: 8 }, accountButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  eyebrow: { fontSize: 11, fontWeight: "800", letterSpacing: 1.9 }, title: { fontSize: 37, fontWeight: "700", letterSpacing: -1.5 },
  subtitle: { fontSize: 16, lineHeight: 22, marginTop: 5 }, sectionLabel: { fontSize: 12, fontWeight: "700", letterSpacing: 1.1, marginTop: 30, marginBottom: 10, marginLeft: 4 },
  invitations: { gap: 9 }, invitationCard: { borderRadius: 17, padding: 15, gap: 13 }, invitationTop: { flexDirection: "row", alignItems: "center", gap: 12 }, invitationTitle: { fontSize: 17, fontWeight: "600" }, invitationActions: { flexDirection: "row", justifyContent: "flex-end", gap: 8 }, invitationButton: { minHeight: 38, paddingHorizontal: 16, borderRadius: 12, alignItems: "center", justifyContent: "center" }, joinButton: { minWidth: 88 }, invitationPrimary: { fontSize: 14, fontWeight: "700" }, invitationSecondary: { fontSize: 14, fontWeight: "600" },
  row: { overflow: "hidden" }, rowInner: { minHeight: 76, flexDirection: "row", alignItems: "center", paddingHorizontal: 16, gap: 14 },
  rowIcon: { width: 42, height: 42, borderRadius: 13, alignItems: "center", justifyContent: "center" }, rowText: { flex: 1, gap: 3 }, rowTitle: { fontSize: 17, fontWeight: "600", letterSpacing: -0.25 }, rowDetail: { fontSize: 13 },
  empty: { alignItems: "center", justifyContent: "center", paddingHorizontal: 20, paddingTop: 110, gap: 12 }, emptyIcon: { width: 80, height: 80, borderRadius: 24, alignItems: "center", justifyContent: "center", marginBottom: 12 },
  emptyTitle: { fontSize: 21, fontWeight: "700", letterSpacing: -0.5, textAlign: "center" }, emptyBody: { fontSize: 15, lineHeight: 22, textAlign: "center", maxWidth: 300 },
  emptyButton: { marginTop: 14, borderRadius: 15, overflow: "hidden" }, emptyButtonText: { fontSize: 16, fontWeight: "700", paddingHorizontal: 25, paddingVertical: 15 }, retry: { fontSize: 16, fontWeight: "600", marginTop: 12 }, hint: { fontSize: 14, lineHeight: 20, paddingHorizontal: 4 },
});
