import { ScreenTransition } from "../../../shared/ui/ScreenTransition";
import { useEffect, useRef, useState } from "react";
import {
  ActionSheetIOS,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { SymbolView } from "expo-symbols";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { FormField } from "../../../shared/ui/FormField";
import { FormSheet } from "../../../shared/ui/FormSheet";
import { SyncBanner } from "../../../shared/ui/SyncBanner";
import { PageHeader } from "../../../shared/ui/PageHeader";
import { getQueueOwner } from "../../../lib/queueAccess";
import { useMobileSession } from "../../../lib/MobileSessionProvider";
import { useServer } from "../../../lib/ServerProvider";
import { useOfflineStatus } from "../../../lib/OfflineDataProvider";
import { clearOfflineFiles } from "../../../lib/offlineStorage";
import { getActiveQueue, offlineErrorKey } from "../../../lib/offlineQueueStore";
import { unregisterCurrentPushToken } from "../../../lib/usePushNotifications";
import {
  analyticsConfigured,
  loadAnalyticsConsent,
  setAnalyticsConsent,
} from "../../../lib/analytics";
import { usePalette } from "../../../shared/design-system/theme";
import { setAppLanguage } from "../../../i18n";
import { tokenDurations, useApiKeys } from "../hooks/useApiKeys";

const dateLabel = (
  value: Date | string | null,
  locale: string | undefined,
  never: string,
) =>
  value
    ? new Date(value).toLocaleDateString(locale, {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : never;
const errorMessage = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback;

export default function AccountScreen() {
  const colors = usePalette();
  const { t, i18n } = useTranslation();
  const { client: authClient, url: baseURL } = useServer();
  const queryClient = useQueryClient();
  const { identity, authenticated, access, signOut: forgetSession } = useMobileSession();
  const session = identity ? { user: identity } : null;
  const offlineStatus = useOfflineStatus();
  const { pending, discard } = offlineStatus;
  const syncErrorKey = offlineErrorKey(offlineStatus);
  const signingOut = useRef(false);
  const signOut = async () => {
    if (signingOut.current) return;
    signingOut.current = true;
    // The first queue read may still be in progress; absence is not proof that there are no edits.
    access.suspend(); // Stop new writes before examining/preserving an in-flight queue.
    const candidate = getActiveQueue();
    const owner = candidate ? getQueueOwner(candidate) : undefined;
    const queue = owner?.access === access && owner.userId === identity?.id ? candidate : null;
    const preserveQueue = !queue || queue.shouldPreserveOnSignOut();
    try {
      void unregisterCurrentPushToken(authClient, baseURL).catch(() => {});
      if (pending && !preserveQueue && !(await discard())) return;
      // Forget local account selection even when the network cannot revoke the server session.
      // Expo clears the credential cache as sign-out begins; the durable tombstone prevents
      // a late session response or next startup from silently restoring signed-out local data.
      queryClient.clear();
      if (identity) await clearOfflineFiles(baseURL, identity.id, preserveQueue);
      await forgetSession();
    } catch (error) {
      Alert.alert(
        t("account.signOutError"),
        errorMessage(error, t("common.retry")),
      );
    } finally { signingOut.current = false; }
  };
  const confirmSignOut = () =>
    Alert.alert(
      t("account.signOutConfirm"),
      syncErrorKey
        ? t(syncErrorKey)
        : pending
          ? t("account.signOutPending", { count: pending })
          : t("account.signOutSaved"),
      [
        { text: t("common.cancel") },
        {
          text: t("account.signOut"),
          style: "destructive",
          onPress: () => void signOut(),
        },
      ],
    );
  const apiKeys = useApiKeys(authClient, authenticated ? identity?.id : undefined);
  const [analyticsEnabled, setAnalyticsEnabled] = useState(false);
  useEffect(() => {
    void loadAnalyticsConsent()
      .then(setAnalyticsEnabled)
      .catch(() => {});
  }, []);
  const chooseLanguage = () =>
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: t("account.languageTitle"),
        options: [
          t("common.cancel"),
          `${i18n.resolvedLanguage === "en" ? "✓ " : ""}${t("account.languageEnglish")}`,
          `${i18n.resolvedLanguage === "ru" ? "✓ " : ""}${t("account.languageRussian")}`,
        ],
        cancelButtonIndex: 0,
      },
      (choice) => {
        if (choice === 1) void setAppLanguage("en");
        if (choice === 2) void setAppLanguage("ru");
      },
    );
  const copyKey = async () => {
    if (!apiKeys.createdKey) return;
    await Clipboard.setStringAsync(apiKeys.createdKey.value);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    Alert.alert(t("account.tokenCopied"), t("account.tokenCopiedHint"));
  };
  return (
    <SafeAreaView
      edges={["top"]}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      <ScreenTransition>
        <PageHeader title={t("account.title")} />
        <ScrollView
          style={styles.screen}
          contentContainerStyle={styles.content}
        >
          <SyncBanner />
          <View style={styles.profile}>
            <View
              style={[styles.avatar, { backgroundColor: colors.accentSoft }]}
            >
              <SymbolView
                name="person.crop.circle.fill"
                size={46}
                tintColor={colors.accent}
              />
            </View>
            <Text style={[styles.name, { color: colors.ink }]}>
              {session?.user.name}
            </Text>
            <Text style={[styles.email, { color: colors.secondary }]}>
              {session?.user.email}
            </Text>
          </View>
          <Text style={[styles.section, { color: colors.secondary }]}>
            {t("account.selfHosted")}
          </Text>
          <View style={[styles.group, { backgroundColor: colors.surface }]}>
            <View style={styles.row}>
              <SymbolView
                name="server.rack"
                size={19}
                tintColor={colors.accent}
              />
              <View style={styles.rowText}>
                <Text style={[styles.rowTitle, { color: colors.ink }]}>
                  {t("account.connectedTo")}
                </Text>
                <Text
                  numberOfLines={1}
                  style={[styles.rowDetail, { color: colors.secondary }]}
                >
                  {baseURL}
                </Text>
              </View>
              <View style={styles.connected} />
            </View>
          </View>
          <View style={styles.sectionHead}>
            <Text
              style={[
                styles.section,
                styles.sectionInHead,
                { color: colors.secondary },
              ]}
            >
              {t("account.tokens")}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("account.newToken")}
              onPress={apiKeys.beginCreate}
              style={({ pressed }) => [
                styles.addButton,
                {
                  backgroundColor: colors.accentSoft,
                  opacity: pressed ? 0.65 : 1,
                  transform: [{ scale: pressed ? 0.94 : 1 }],
                },
              ]}
            >
              <SymbolView
                name="plus"
                size={16}
                weight="semibold"
                tintColor={colors.accent}
              />
              <Text style={[styles.addLabel, { color: colors.accent }]}>
                {t("account.new")}
              </Text>
            </Pressable>
          </View>
          <View style={[styles.group, { backgroundColor: colors.surface }]}>
            {apiKeys.isPending ? (
              <Text style={[styles.status, { color: colors.secondary }]}>
                {t("account.loadTokens")}
              </Text>
            ) : apiKeys.error ? (
              <Pressable
                onPress={() => void apiKeys.refetch()}
                style={styles.status}
              >
                <Text style={{ color: colors.destructive }}>
                  {t("account.loadTokensError")}
                </Text>
              </Pressable>
            ) : (apiKeys.data ?? []).length === 0 ? (
              <View style={styles.emptyTokens}>
                <SymbolView
                  name="key.horizontal"
                  size={24}
                  tintColor={colors.tertiary}
                />
                <Text style={[styles.emptyTitle, { color: colors.ink }]}>
                  {t("account.noTokens")}
                </Text>
                <Text style={[styles.emptyDetail, { color: colors.secondary }]}>
                  {t("account.noTokensHint")}
                </Text>
              </View>
            ) : (
              (apiKeys.data ?? []).map((key, index) => (
                <Pressable
                  key={key.id}
                  accessibilityRole="button"
                  accessibilityLabel={t("account.manageToken", {
                    name: key.name ?? t("account.apiToken"),
                  })}
                  onPress={() => apiKeys.showKeyActions(key)}
                  style={({ pressed }) => [
                    styles.tokenRow,
                    index > 0 && {
                      borderTopColor: colors.line,
                      borderTopWidth: StyleSheet.hairlineWidth,
                    },
                    {
                      opacity: pressed ? 0.6 : 1,
                      backgroundColor: pressed ? colors.field : colors.surface,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.tokenIcon,
                      { backgroundColor: colors.accentSoft },
                    ]}
                  >
                    <SymbolView
                      name="key.horizontal"
                      size={18}
                      tintColor={colors.accent}
                    />
                  </View>
                  <View style={styles.rowText}>
                    <Text style={[styles.rowTitle, { color: colors.ink }]}>
                      {key.name ?? t("account.apiToken")}
                    </Text>
                    <Text
                      style={[styles.rowDetail, { color: colors.secondary }]}
                    >
                      {key.start ? `${key.start}… · ` : ""}
                      {t("account.expires", {
                        date: dateLabel(
                          key.expiresAt,
                          i18n.resolvedLanguage,
                          t("common.never"),
                        ),
                      })}
                    </Text>
                    {!!key.lastRequest && (
                      <Text
                        style={[styles.rowDetail, { color: colors.tertiary }]}
                      >
                        {t("account.lastUsed", {
                          date: dateLabel(
                            key.lastRequest,
                            i18n.resolvedLanguage,
                            t("common.never"),
                          ),
                        })}
                      </Text>
                    )}
                  </View>
                  <SymbolView
                    name="ellipsis"
                    size={18}
                    tintColor={colors.secondary}
                  />
                </Pressable>
              ))
            )}
          </View>
          <Text style={[styles.help, { color: colors.secondary }]}>
            {t("account.tokenAccess")}
          </Text>
          {analyticsConfigured && (
            <>
              <Text style={[styles.section, { color: colors.secondary }]}>
                {t("account.privacy")}
              </Text>
              <View style={[styles.group, { backgroundColor: colors.surface }]}>
                <View style={styles.row}>
                  <SymbolView
                    name="chart.bar"
                    size={19}
                    tintColor={colors.accent}
                  />
                  <View style={styles.rowText}>
                    <Text style={[styles.rowTitle, { color: colors.ink }]}>
                      {t("account.analytics")}
                    </Text>
                    <Text
                      style={[styles.rowDetail, { color: colors.secondary }]}
                    >
                      {t("account.analyticsHint")}
                    </Text>
                  </View>
                  <Switch
                    value={analyticsEnabled}
                    onValueChange={(value) => {
                      setAnalyticsEnabled(value);
                      void setAnalyticsConsent(value);
                    }}
                    trackColor={{ true: colors.accent }}
                  />
                </View>
              </View>
            </>
          )}
          <Text style={[styles.section, { color: colors.secondary }]}>
            {t("account.account")}
          </Text>
          <View style={[styles.group, { backgroundColor: colors.surface }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("account.language")}
              onPress={chooseLanguage}
              style={({ pressed }) => [
                styles.row,
                { opacity: pressed ? 0.55 : 1 },
              ]}
            >
              <SymbolView name="globe" size={19} tintColor={colors.accent} />
              <Text style={[styles.rowTitle, { color: colors.ink, flex: 1 }]}>
                {t("account.language")}
              </Text>
              <Text style={[styles.rowDetail, { color: colors.secondary }]}>
                {i18n.resolvedLanguage === "ru"
                  ? t("account.languageRussian")
                  : t("account.languageEnglish")}
              </Text>
              <SymbolView
                name="chevron.right"
                size={14}
                tintColor={colors.tertiary}
              />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={confirmSignOut}
              style={({ pressed }) => [
                styles.row,
                { opacity: pressed ? 0.55 : 1 },
              ]}
            >
              <SymbolView
                name="rectangle.portrait.and.arrow.right"
                size={19}
                tintColor={colors.destructive}
              />
              <Text style={[styles.rowTitle, { color: colors.destructive }]}>
                {t("account.signOut")}
              </Text>
            </Pressable>
          </View>
          <Text style={[styles.note, { color: colors.tertiary }]}>
            {t("account.yourData")}
          </Text>
          <FormSheet
            visible={apiKeys.createVisible}
            title={t("account.newToken")}
            action={t("common.create")}
            canSave={!!apiKeys.keyName.trim()}
            saving={apiKeys.creating}
            onClose={() => apiKeys.setCreateVisible(false)}
            onSave={() => void apiKeys.createKey()}
          >
            <FormField
              label={t("account.tokenName")}
              placeholder={t("account.tokenNamePlaceholder")}
              value={apiKeys.keyName}
              onChangeText={apiKeys.setKeyName}
              autoFocus
              maxLength={80}
              returnKeyType="done"
              onSubmitEditing={() => void apiKeys.createKey()}
            />
            <View>
              <Text style={[styles.sheetLabel, { color: colors.secondary }]}>
                {t("account.expiresAfter")}
              </Text>
              <View style={styles.durations}>
                {tokenDurations.map((option, index) => (
                  <Pressable
                    key={option.seconds}
                    accessibilityRole="button"
                    accessibilityState={{
                      selected: apiKeys.duration === option.seconds,
                    }}
                    onPress={() => {
                      apiKeys.setDuration(option.seconds);
                      void Haptics.selectionAsync();
                    }}
                    style={[
                      styles.duration,
                      {
                        backgroundColor:
                          apiKeys.duration === option.seconds
                            ? colors.accent
                            : colors.accentSoft,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.durationText,
                        {
                          color:
                            apiKeys.duration === option.seconds
                              ? colors.background
                              : colors.accent,
                        },
                      ]}
                    >
                      {t(
                        index === 0
                          ? "account.days30"
                          : index === 1
                            ? "account.days90"
                            : "account.year1",
                      )}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
            <Text style={[styles.help, { color: colors.secondary }]}>
              {t("account.tokenHelp")}
            </Text>
          </FormSheet>
          <FormSheet
            visible={!!apiKeys.renaming}
            title={t("account.renameToken")}
            canSave={!!apiKeys.renamedName.trim()}
            saving={apiKeys.savingName}
            onClose={() => apiKeys.setRenaming(null)}
            onSave={() => void apiKeys.saveName()}
          >
            <FormField
              label={t("account.tokenName")}
              value={apiKeys.renamedName}
              onChangeText={apiKeys.setRenamedName}
              autoFocus
              maxLength={80}
              returnKeyType="done"
              onSubmitEditing={() => void apiKeys.saveName()}
            />
          </FormSheet>
          <FormSheet
            visible={!!apiKeys.createdKey}
            title={t("account.tokenCreated")}
            action={t("common.done")}
            onClose={() => apiKeys.setCreatedKey(null)}
            onSave={() => apiKeys.setCreatedKey(null)}
          >
            <Text style={[styles.createdTitle, { color: colors.ink }]}>
              {t("account.copyNow")}
            </Text>
            <Text style={[styles.help, { color: colors.secondary }]}>
              {t("account.secretHint", { name: apiKeys.createdKey?.name })}
            </Text>
            <View
              style={[
                styles.secretBox,
                { backgroundColor: colors.surface, borderColor: colors.line },
              ]}
            >
              <Text
                selectable
                style={[styles.secretText, { color: colors.ink }]}
              >
                {apiKeys.createdKey?.value}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("account.copyToken")}
              onPress={() => void copyKey()}
              style={({ pressed }) => [
                styles.copyButton,
                {
                  backgroundColor: colors.accent,
                  opacity: pressed ? 0.7 : 1,
                  transform: [{ scale: pressed ? 0.98 : 1 }],
                },
              ]}
            >
              <SymbolView
                name="doc.on.doc"
                size={18}
                tintColor={colors.background}
              />
              <Text style={[styles.copyText, { color: colors.background }]}>
                {t("account.copyToken")}
              </Text>
            </Pressable>
          </FormSheet>
        </ScrollView>
      </ScreenTransition>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 40 },
  profile: { alignItems: "center", paddingTop: 20, paddingBottom: 45, gap: 5 },
  avatar: {
    width: 90,
    height: 90,
    borderRadius: 45,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  name: { fontSize: 22, fontWeight: "600" },
  email: { fontSize: 15 },
  section: {
    fontSize: 12,
    fontWeight: "600",
    marginBottom: 10,
    marginLeft: 5,
    marginTop: 18,
  },
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 18,
    marginBottom: 10,
  },
  sectionInHead: { marginTop: 0, marginBottom: 0 },
  group: { borderRadius: 12, overflow: "hidden" },
  row: {
    minHeight: 62,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingHorizontal: 17,
  },
  rowText: { flex: 1, gap: 3 },
  rowTitle: { fontSize: 16, fontWeight: "600" },
  rowDetail: { fontSize: 13 },
  connected: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: "#54B77A",
  },
  addButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 13,
    height: 34,
    borderRadius: 12,
  },
  addLabel: { fontSize: 14, fontWeight: "600" },
  status: { padding: 19, fontSize: 14 },
  emptyTokens: { alignItems: "center", paddingVertical: 28, gap: 6 },
  emptyTitle: { fontSize: 16, fontWeight: "600", marginTop: 3 },
  emptyDetail: { fontSize: 13 },
  tokenRow: {
    minHeight: 70,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  tokenIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  help: { fontSize: 13, lineHeight: 19, marginTop: 10 },
  sheetLabel: { fontSize: 13, fontWeight: "600", marginBottom: 10 },
  durations: { flexDirection: "row", gap: 7 },
  duration: {
    flex: 1,
    minHeight: 42,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
  },
  durationText: { fontSize: 13, fontWeight: "600" },
  createdTitle: { fontSize: 21, fontWeight: "600" },
  secretBox: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    padding: 16,
  },
  secretText: { fontSize: 14, lineHeight: 21, fontFamily: "Menlo" },
  copyButton: {
    minHeight: 52,
    borderRadius: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 9,
  },
  copyText: { fontSize: 16, fontWeight: "600" },
  note: { fontSize: 13, textAlign: "center", marginTop: 28 },
});
