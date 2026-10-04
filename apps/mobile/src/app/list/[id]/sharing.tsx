import { useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { SymbolView } from "expo-symbols";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ListSharing, ShoppingList } from "@shoppy/shared";
import { FormField } from "../../../components/FormField";
import { FormSheet } from "../../../components/FormSheet";
import { PageHeader } from "../../../components/PageHeader";
import { api } from "../../../lib/api";
import { useServer } from "../../../lib/ServerProvider";
import { usePalette } from "../../../ui/theme";

const message = (error: unknown) => error instanceof Error ? error.message : "Please try again.";

export default function SharingScreen() {
  const { client: authClient } = useServer();
  const { id } = useLocalSearchParams<{ id: string }>();
  const colors = usePalette();
  const queryClient = useQueryClient();
  const { data: session } = authClient.useSession();
  const list = queryClient.getQueryData<ShoppingList[]>(["lists"])?.find((entry) => entry.id === id);
  const sharingKey = ["sharing", id] as const;
  const { data: sharing, isPending, error, refetch } = useQuery({ queryKey: sharingKey, queryFn: () => api.sharing(id), enabled: !!id, refetchInterval: 60_000 });
  const isOwner = sharing?.owner.id === session?.user.id;
  const [inviteVisible, setInviteVisible] = useState(false);
  const [email, setEmail] = useState("");
  const [inviting, setInviting] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const invite = async () => {
    const address = email.trim().toLowerCase();
    if (!address || inviting) return;
    setInviting(true);
    try {
      const added = await api.inviteToList(id, address);
      queryClient.setQueryData<ListSharing>(sharingKey, (current) => current ? { ...current, invitations: [...current.invitations, added] } : current);
      setInviteVisible(false);
      setEmail("");
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) { Alert.alert("Couldn't invite person", message(error)); }
    finally { setInviting(false); }
  };
  const removeMember = async (memberId: string, name: string) => {
    const previous = queryClient.getQueryData<ListSharing>(sharingKey);
    queryClient.setQueryData<ListSharing>(sharingKey, (current) => current ? { ...current, members: current.members.filter((entry) => entry.id !== memberId) } : current);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try { await api.removeMember(id, memberId); void queryClient.invalidateQueries({ queryKey: sharingKey }); }
    catch (error) { queryClient.setQueryData(sharingKey, previous); Alert.alert(`Couldn't remove ${name}`, message(error)); }
  };
  const revokeInvitation = async (invitationId: string) => {
    const previous = queryClient.getQueryData<ListSharing>(sharingKey);
    queryClient.setQueryData<ListSharing>(sharingKey, (current) => current ? { ...current, invitations: current.invitations.filter((entry) => entry.id !== invitationId) } : current);
    void Haptics.selectionAsync();
    try { await api.revokeInvitation(id, invitationId); void queryClient.invalidateQueries({ queryKey: sharingKey }); }
    catch (error) { queryClient.setQueryData(sharingKey, previous); Alert.alert("Couldn't cancel invitation", message(error)); }
  };
  const leave = async () => {
    if (leaving) return;
    setLeaving(true);
    const previous = queryClient.getQueryData<ShoppingList[]>(["lists"]);
    queryClient.setQueryData<ShoppingList[]>(["lists"], (current = []) => current.filter((entry) => entry.id !== id));
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try { await api.leaveList(id); router.dismissTo("/"); void queryClient.invalidateQueries({ queryKey: ["lists"] }); }
    catch (error) { queryClient.setQueryData(["lists"], previous); Alert.alert("Couldn't leave list", message(error)); }
    finally { setLeaving(false); }
  };
  return <SafeAreaView edges={["top"]} style={[styles.screen, { backgroundColor: colors.background }]}><PageHeader title="People" backLabel="List" /><ScrollView style={styles.screen} contentContainerStyle={styles.content}>
    <Text style={[styles.intro, { color: colors.secondary }]}>{list?.name ?? "This list"} is shared with the people below. Everyone who joins can add, complete, and edit items.</Text>
    {isPending ? <Text style={[styles.status, { color: colors.secondary }]}>Loading people…</Text> : error ? <Pressable onPress={() => void refetch()}><Text style={[styles.status, { color: colors.destructive }]}>Couldn't load sharing. Tap to retry.</Text></Pressable> : sharing && <>
      <Text style={[styles.section, { color: colors.secondary }]}>PEOPLE · {sharing.members.length + 1}</Text>
      <View style={[styles.group, { backgroundColor: colors.surface }]}>
        <View style={styles.row}><View style={[styles.avatar, { backgroundColor: colors.accentSoft }]}><SymbolView name="person.fill" size={18} tintColor={colors.accent} /></View><View style={styles.rowText}><Text style={[styles.name, { color: colors.ink }]}>{sharing.owner.name}{sharing.owner.id === session?.user.id ? " (you)" : ""}</Text><Text style={[styles.detail, { color: colors.secondary }]}>{sharing.owner.email} · Owner</Text></View></View>
        {sharing.members.map((member) => <View key={member.id} style={[styles.row, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line }]}><View style={[styles.avatar, { backgroundColor: colors.accentSoft }]}><SymbolView name="person.fill" size={18} tintColor={colors.accent} /></View><View style={styles.rowText}><Text style={[styles.name, { color: colors.ink }]}>{member.name}{member.id === session?.user.id ? " (you)" : ""}</Text><Text style={[styles.detail, { color: colors.secondary }]}>{member.email} · Collaborator</Text></View>{isOwner && <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${member.name}`} onPress={() => Alert.alert("Remove collaborator?", `${member.name} will lose access to this list.`, [{ text: "Cancel" }, { text: "Remove", style: "destructive", onPress: () => void removeMember(member.id, member.name) }])} style={({ pressed }) => [styles.smallAction, { opacity: pressed ? 0.5 : 1 }]}><SymbolView name="minus.circle" size={21} tintColor={colors.destructive} /></Pressable>}</View>)}
      </View>
      {isOwner && <>
        <Pressable accessibilityRole="button" onPress={() => { setEmail(""); setInviteVisible(true); void Haptics.selectionAsync(); }} style={({ pressed }) => [styles.inviteButton, { backgroundColor: colors.accentSoft, opacity: pressed ? 0.65 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] }]}><SymbolView name="person.badge.plus" size={20} tintColor={colors.accent} /><Text style={[styles.inviteLabel, { color: colors.accent }]}>Invite someone</Text></Pressable>
        {sharing.invitations.length > 0 && <><Text style={[styles.section, { color: colors.secondary }]}>PENDING INVITATIONS · {sharing.invitations.length}</Text><View style={[styles.group, { backgroundColor: colors.surface }]}>{sharing.invitations.map((invitation, index) => <View key={invitation.id} style={[styles.row, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line }]}><View style={[styles.avatar, { backgroundColor: colors.field }]}><SymbolView name="envelope" size={18} tintColor={colors.secondary} /></View><View style={styles.rowText}><Text style={[styles.name, { color: colors.ink }]}>{invitation.email}</Text><Text style={[styles.detail, { color: colors.secondary }]}>Waiting to join</Text></View><Pressable accessibilityRole="button" accessibilityLabel={`Cancel invitation for ${invitation.email}`} onPress={() => Alert.alert("Cancel invitation?", invitation.email, [{ text: "Keep" }, { text: "Cancel invitation", style: "destructive", onPress: () => void revokeInvitation(invitation.id) }])} style={({ pressed }) => [styles.smallAction, { opacity: pressed ? 0.5 : 1 }]}><SymbolView name="xmark.circle" size={21} tintColor={colors.destructive} /></Pressable></View>)}</View></>}
        <Text style={[styles.note, { color: colors.secondary }]}>Invitations appear in Shoppy when someone signs in with that email. No email is sent automatically.</Text>
      </>}
      {!isOwner && <Pressable accessibilityRole="button" onPress={() => Alert.alert("Leave this list?", "You'll lose access to its items. The owner can invite you again.", [{ text: "Cancel" }, { text: "Leave list", style: "destructive", onPress: () => void leave() }])} style={({ pressed }) => [styles.leaveButton, { backgroundColor: colors.surface, opacity: pressed ? 0.65 : 1 }]}><SymbolView name="rectangle.portrait.and.arrow.right" size={18} tintColor={colors.destructive} /><Text style={[styles.inviteLabel, { color: colors.destructive }]}>Leave shared list</Text></Pressable>}
    </>}
    <FormSheet visible={inviteVisible} title="Invite someone" action="Invite" canSave={!!email.trim()} saving={inviting} onClose={() => setInviteVisible(false)} onSave={() => void invite()}>
      <FormField label="EMAIL" placeholder="friend@example.com" value={email} onChangeText={setEmail} autoFocus autoCapitalize="none" keyboardType="email-address" textContentType="emailAddress" returnKeyType="done" onSubmitEditing={() => void invite()} />
      <Text style={[styles.note, { color: colors.secondary }]}>They'll see this invitation after their server administrator creates an account for this email and they sign in.</Text>
    </FormSheet>
  </ScrollView></SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 }, content: { paddingHorizontal: 20, paddingTop: 22, paddingBottom: 55 }, intro: { fontSize: 15, lineHeight: 22, marginBottom: 13 }, status: { fontSize: 15, marginTop: 30 }, section: { fontSize: 12, fontWeight: "700", letterSpacing: 1.05, marginTop: 22, marginBottom: 10, marginLeft: 4 },
  group: { borderRadius: 17, overflow: "hidden" }, row: { minHeight: 66, flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 10, gap: 12 }, avatar: { width: 37, height: 37, borderRadius: 12, alignItems: "center", justifyContent: "center" }, rowText: { flex: 1, gap: 3 }, name: { fontSize: 16, fontWeight: "600" }, detail: { fontSize: 13 }, smallAction: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  inviteButton: { minHeight: 54, borderRadius: 15, marginTop: 16, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 9 }, inviteLabel: { fontSize: 16, fontWeight: "700" }, leaveButton: { minHeight: 54, borderRadius: 15, marginTop: 25, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 9 }, note: { fontSize: 13, lineHeight: 19, marginTop: 16 },
});
