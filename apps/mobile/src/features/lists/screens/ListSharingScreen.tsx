import { ScreenTransition } from "../../../shared/ui/ScreenTransition";
import { useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import { SafeAreaView } from "react-native-safe-area-context";
import { SymbolView } from "expo-symbols";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { ListSharing, ShoppingList } from "@shoppy/shared";
import { FormField } from "../../../shared/ui/FormField";
import { FormSheet } from "../../../shared/ui/FormSheet";
import { PageHeader } from "../../../shared/ui/PageHeader";
import { api } from "../../../lib/api";
import { useMobileSession } from "../../../lib/MobileSessionProvider";
import { useServer } from "../../../lib/ServerProvider";
import { usePalette } from "../../../shared/design-system/theme";

export default function SharingScreen() {
  const { url: serverUrl } = useServer();
  const { id } = useLocalSearchParams<{ id: string }>();
  const colors = usePalette();
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { identity } = useMobileSession();
  const session = identity ? { user: identity } : null;
  const list = queryClient
    .getQueryData<ShoppingList[]>(["lists"])
    ?.find((entry) => entry.id === id);
  const sharingKey = ["sharing", id] as const;
  const {
    data: sharing,
    isPending,
    error,
    refetch,
  } = useQuery({
    queryKey: sharingKey,
    queryFn: () => api.sharing(id),
    enabled: !!id,
    refetchInterval: 60_000,
  });
  const isOwner = sharing?.owner.id === session?.user.id;
  const [inviteVisible, setInviteVisible] = useState(false);
  const [email, setEmail] = useState("");
  const [inviting, setInviting] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [linkPending, setLinkPending] = useState(false);
  const shareLink = async () => {
    if (linkPending) return;
    setLinkPending(true);
    try {
      const link = sharing?.shareLink ?? (await api.createShareLink(id));
      queryClient.setQueryData<ListSharing>(sharingKey, (current) =>
        current ? { ...current, shareLink: link } : current,
      );
      const address = `${serverUrl}/invite/${link.token}`;
      await Share.share({
        message: t("sharing.linkMessage", {
          name: list?.name ?? t("list.backLabel"),
          address,
        }),
      });
    } catch (error) {
      Alert.alert(
        t("sharing.linkError"),
        error instanceof Error ? error.message : t("common.retry"),
      );
    } finally {
      setLinkPending(false);
    }
  };
  const copyLink = async () => {
    if (!sharing?.shareLink) return;
    await Clipboard.setStringAsync(
      `${serverUrl}/invite/${sharing.shareLink.token}`,
    );
    Alert.alert(t("sharing.linkCopied"));
  };
  const revokeLink = async () => {
    try {
      await api.revokeShareLink(id);
      queryClient.setQueryData<ListSharing>(sharingKey, (current) =>
        current ? { ...current, shareLink: null } : current,
      );
    } catch (error) {
      Alert.alert(
        t("sharing.linkError"),
        error instanceof Error ? error.message : t("common.retry"),
      );
    }
  };
  const invite = async () => {
    const address = email.trim().toLowerCase();
    if (!address || inviting) return;
    setInviting(true);
    try {
      const added = await api.inviteToList(id, address);
      queryClient.setQueryData<ListSharing>(sharingKey, (current) =>
        current
          ? { ...current, invitations: [...current.invitations, added] }
          : current,
      );
      setInviteVisible(false);
      setEmail("");
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      Alert.alert(
        t("sharing.inviteError"),
        error instanceof Error ? error.message : t("common.retry"),
      );
    } finally {
      setInviting(false);
    }
  };
  const removeMember = async (memberId: string, name: string) => {
    const previous = queryClient.getQueryData<ListSharing>(sharingKey);
    queryClient.setQueryData<ListSharing>(sharingKey, (current) =>
      current
        ? {
            ...current,
            members: current.members.filter((entry) => entry.id !== memberId),
          }
        : current,
    );
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      await api.removeMember(id, memberId);
      void queryClient.invalidateQueries({ queryKey: sharingKey });
    } catch (error) {
      queryClient.setQueryData(sharingKey, previous);
      Alert.alert(
        t("sharing.removeError", { name }),
        error instanceof Error ? error.message : t("common.retry"),
      );
    }
  };
  const revokeInvitation = async (invitationId: string) => {
    const previous = queryClient.getQueryData<ListSharing>(sharingKey);
    queryClient.setQueryData<ListSharing>(sharingKey, (current) =>
      current
        ? {
            ...current,
            invitations: current.invitations.filter(
              (entry) => entry.id !== invitationId,
            ),
          }
        : current,
    );
    void Haptics.selectionAsync();
    try {
      await api.revokeInvitation(id, invitationId);
      void queryClient.invalidateQueries({ queryKey: sharingKey });
    } catch (error) {
      queryClient.setQueryData(sharingKey, previous);
      Alert.alert(
        t("sharing.cancelInviteError"),
        error instanceof Error ? error.message : t("common.retry"),
      );
    }
  };
  const leave = async () => {
    if (leaving) return;
    setLeaving(true);
    const previous = queryClient.getQueryData<ShoppingList[]>(["lists"]);
    queryClient.setQueryData<ShoppingList[]>(["lists"], (current = []) =>
      current.filter((entry) => entry.id !== id),
    );
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      await api.leaveList(id);
      router.dismissTo("/");
      void queryClient.invalidateQueries({ queryKey: ["lists"] });
    } catch (error) {
      queryClient.setQueryData(["lists"], previous);
      Alert.alert(
        t("sharing.leaveError"),
        error instanceof Error ? error.message : t("common.retry"),
      );
    } finally {
      setLeaving(false);
    }
  };
  return (
    <SafeAreaView
      edges={["top"]}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      <ScreenTransition>
        <PageHeader title={t("sharing.title")} backLabel="List" />
        <ScrollView
          style={styles.screen}
          contentContainerStyle={styles.content}
        >
          <Text style={[styles.intro, { color: colors.secondary }]}>
            {t("sharing.intro", { name: list?.name ?? t("list.backLabel") })}
          </Text>
          {isPending ? (
            <Text style={[styles.status, { color: colors.secondary }]}>
              {t("sharing.loading")}
            </Text>
          ) : error ? (
            <Pressable onPress={() => void refetch()}>
              <Text style={[styles.status, { color: colors.destructive }]}>
                {t("sharing.loadError")}
              </Text>
            </Pressable>
          ) : (
            sharing && (
              <>
                <Text style={[styles.section, { color: colors.secondary }]}>
                  {t("sharing.people", { count: sharing.members.length + 1 })}
                </Text>
                <View
                  style={[styles.group, { backgroundColor: colors.surface }]}
                >
                  <View style={styles.row}>
                    <View
                      style={[
                        styles.avatar,
                        { backgroundColor: colors.accentSoft },
                      ]}
                    >
                      <SymbolView
                        name="person.fill"
                        size={18}
                        tintColor={colors.accent}
                      />
                    </View>
                    <View style={styles.rowText}>
                      <Text style={[styles.name, { color: colors.ink }]}>
                        {sharing.owner.name}
                        {sharing.owner.id === session?.user.id
                          ? ` (${t("sharing.you")})`
                          : ""}
                      </Text>
                      <Text
                        style={[styles.detail, { color: colors.secondary }]}
                      >
                        {sharing.owner.email} · {t("sharing.owner")}
                      </Text>
                    </View>
                  </View>
                  {sharing.members.map((member) => (
                    <View
                      key={member.id}
                      style={[
                        styles.row,
                        {
                          borderTopWidth: StyleSheet.hairlineWidth,
                          borderTopColor: colors.line,
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.avatar,
                          { backgroundColor: colors.accentSoft },
                        ]}
                      >
                        <SymbolView
                          name="person.fill"
                          size={18}
                          tintColor={colors.accent}
                        />
                      </View>
                      <View style={styles.rowText}>
                        <Text style={[styles.name, { color: colors.ink }]}>
                          {member.name}
                          {member.id === session?.user.id
                            ? ` (${t("sharing.you")})`
                            : ""}
                        </Text>
                        <Text
                          style={[styles.detail, { color: colors.secondary }]}
                        >
                          {member.email} · {t("sharing.collaborator")}
                        </Text>
                      </View>
                      {isOwner && (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={t("sharing.removeMember", {
                            name: member.name,
                          })}
                          onPress={() =>
                            Alert.alert(
                              t("sharing.removeTitle"),
                              t("sharing.removeHint", { name: member.name }),
                              [
                                { text: t("common.cancel") },
                                {
                                  text: t("common.remove"),
                                  style: "destructive",
                                  onPress: () =>
                                    void removeMember(member.id, member.name),
                                },
                              ],
                            )
                          }
                          style={({ pressed }) => [
                            styles.smallAction,
                            { opacity: pressed ? 0.5 : 1 },
                          ]}
                        >
                          <SymbolView
                            name="minus.circle"
                            size={21}
                            tintColor={colors.destructive}
                          />
                        </Pressable>
                      )}
                    </View>
                  ))}
                </View>
                {isOwner && (
                  <>
                    <Text style={[styles.section, { color: colors.secondary }]}>
                      {t("sharing.linkSection")}
                    </Text>
                    <Text
                      style={[
                        styles.note,
                        { color: colors.secondary, marginTop: 0 },
                      ]}
                    >
                      {t("sharing.linkHint")}
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => void shareLink()}
                      disabled={linkPending}
                      style={({ pressed }) => [
                        styles.inviteButton,
                        {
                          backgroundColor: colors.accentSoft,
                          opacity: pressed || linkPending ? 0.65 : 1,
                        },
                      ]}
                    >
                      <SymbolView
                        name="square.and.arrow.up"
                        size={20}
                        tintColor={colors.accent}
                      />
                      <Text
                        style={[styles.inviteLabel, { color: colors.accent }]}
                      >
                        {linkPending
                          ? t("common.pleaseWait")
                          : t("sharing.shareLink")}
                      </Text>
                    </Pressable>
                    {sharing.shareLink && (
                      <View style={styles.linkActions}>
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => void copyLink()}
                        >
                          <Text
                            style={[
                              styles.linkAction,
                              { color: colors.accent },
                            ]}
                          >
                            {t("sharing.copyLink")}
                          </Text>
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          onPress={() =>
                            Alert.alert(
                              t("sharing.revokeLinkTitle"),
                              t("sharing.revokeLinkHint"),
                              [
                                { text: t("common.cancel") },
                                {
                                  text: t("sharing.revokeLink"),
                                  style: "destructive",
                                  onPress: () => void revokeLink(),
                                },
                              ],
                            )
                          }
                        >
                          <Text
                            style={[
                              styles.linkAction,
                              { color: colors.destructive },
                            ]}
                          >
                            {t("sharing.revokeLink")}
                          </Text>
                        </Pressable>
                      </View>
                    )}
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        setEmail("");
                        setInviteVisible(true);
                        void Haptics.selectionAsync();
                      }}
                      style={({ pressed }) => [
                        styles.inviteButton,
                        {
                          backgroundColor: colors.accentSoft,
                          opacity: pressed ? 0.65 : 1,
                          transform: [{ scale: pressed ? 0.98 : 1 }],
                        },
                      ]}
                    >
                      <SymbolView
                        name="person.badge.plus"
                        size={20}
                        tintColor={colors.accent}
                      />
                      <Text
                        style={[styles.inviteLabel, { color: colors.accent }]}
                      >
                        {t("sharing.invite")}
                      </Text>
                    </Pressable>
                    {sharing.invitations.length > 0 && (
                      <>
                        <Text
                          style={[styles.section, { color: colors.secondary }]}
                        >
                          {t("sharing.pending", {
                            count: sharing.invitations.length,
                          })}
                        </Text>
                        <View
                          style={[
                            styles.group,
                            { backgroundColor: colors.surface },
                          ]}
                        >
                          {sharing.invitations.map((invitation, index) => (
                            <View
                              key={invitation.id}
                              style={[
                                styles.row,
                                index > 0 && {
                                  borderTopWidth: StyleSheet.hairlineWidth,
                                  borderTopColor: colors.line,
                                },
                              ]}
                            >
                              <View
                                style={[
                                  styles.avatar,
                                  { backgroundColor: colors.field },
                                ]}
                              >
                                <SymbolView
                                  name="envelope"
                                  size={18}
                                  tintColor={colors.secondary}
                                />
                              </View>
                              <View style={styles.rowText}>
                                <Text
                                  style={[styles.name, { color: colors.ink }]}
                                >
                                  {invitation.email}
                                </Text>
                                <Text
                                  style={[
                                    styles.detail,
                                    { color: colors.secondary },
                                  ]}
                                >
                                  {t("sharing.waiting")}
                                </Text>
                              </View>
                              <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={`${t("sharing.cancelInvite")} ${invitation.email}`}
                                onPress={() =>
                                  Alert.alert(
                                    t("sharing.cancelInviteTitle"),
                                    invitation.email,
                                    [
                                      { text: t("common.close") },
                                      {
                                        text: t("sharing.cancelInvite"),
                                        style: "destructive",
                                        onPress: () =>
                                          void revokeInvitation(invitation.id),
                                      },
                                    ],
                                  )
                                }
                                style={({ pressed }) => [
                                  styles.smallAction,
                                  { opacity: pressed ? 0.5 : 1 },
                                ]}
                              >
                                <SymbolView
                                  name="xmark.circle"
                                  size={21}
                                  tintColor={colors.destructive}
                                />
                              </Pressable>
                            </View>
                          ))}
                        </View>
                      </>
                    )}
                    <Text style={[styles.note, { color: colors.secondary }]}>
                      {t("sharing.noEmail")}
                    </Text>
                  </>
                )}
                {!isOwner && (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() =>
                      Alert.alert(
                        t("sharing.leaveTitle"),
                        t("sharing.leaveHint"),
                        [
                          { text: t("common.cancel") },
                          {
                            text: t("sharing.leave"),
                            style: "destructive",
                            onPress: () => void leave(),
                          },
                        ],
                      )
                    }
                    style={({ pressed }) => [
                      styles.leaveButton,
                      {
                        backgroundColor: colors.surface,
                        opacity: pressed ? 0.65 : 1,
                      },
                    ]}
                  >
                    <SymbolView
                      name="rectangle.portrait.and.arrow.right"
                      size={18}
                      tintColor={colors.destructive}
                    />
                    <Text
                      style={[
                        styles.inviteLabel,
                        { color: colors.destructive },
                      ]}
                    >
                      {t("sharing.leave")}
                    </Text>
                  </Pressable>
                )}
              </>
            )
          )}
          <FormSheet
            visible={inviteVisible}
            title={t("sharing.inviteTitle")}
            action={t("common.invite")}
            canSave={!!email.trim()}
            saving={inviting}
            onClose={() => setInviteVisible(false)}
            onSave={() => void invite()}
          >
            <FormField
              label={t("sharing.email")}
              placeholder={t("sharing.emailPlaceholder")}
              value={email}
              onChangeText={setEmail}
              autoFocus
              autoCapitalize="none"
              keyboardType="email-address"
              textContentType="emailAddress"
              returnKeyType="done"
              onSubmitEditing={() => void invite()}
            />
            <Text style={[styles.note, { color: colors.secondary }]}>
              {t("sharing.inviteHint")}
            </Text>
          </FormSheet>
        </ScrollView>
      </ScreenTransition>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: 20, paddingTop: 22, paddingBottom: 55 },
  intro: { fontSize: 15, lineHeight: 22, marginBottom: 13 },
  status: { fontSize: 15, marginTop: 30 },
  section: {
    fontSize: 12,
    fontWeight: "600",
    marginTop: 22,
    marginBottom: 10,
    marginLeft: 4,
  },
  group: { borderRadius: 12, overflow: "hidden" },
  row: {
    minHeight: 66,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 12,
  },
  avatar: {
    width: 37,
    height: 37,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  rowText: { flex: 1, gap: 3 },
  name: { fontSize: 16, fontWeight: "600" },
  detail: { fontSize: 13 },
  smallAction: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  inviteButton: {
    minHeight: 54,
    borderRadius: 15,
    marginTop: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 9,
  },
  inviteLabel: { fontSize: 16, fontWeight: "600" },
  leaveButton: {
    minHeight: 54,
    borderRadius: 15,
    marginTop: 25,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 9,
  },
  note: { fontSize: 13, lineHeight: 19, marginTop: 16 },
  linkActions: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 8,
    marginTop: 14,
  },
  linkAction: { fontSize: 14, fontWeight: "600" },
});
