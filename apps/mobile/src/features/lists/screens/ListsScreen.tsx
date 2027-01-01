import { BrandMark } from "../../../shared/ui/BrandMark";
import { ScreenTransition } from "../../../shared/ui/ScreenTransition";
import { useState } from "react";
import {
  FlatList,
  Keyboard,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { SymbolView } from "expo-symbols";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import type { ShoppingListIcon } from "@shoppy/shared";
import { StyledAction } from "../../../shared/ui/StyledAction";
import { FormField } from "../../../shared/ui/FormField";
import { FormSheet } from "../../../shared/ui/FormSheet";
import { SyncBanner } from "../../../shared/ui/SyncBanner";
import { PressScale } from "../../../shared/ui/PressScale";
import { LIST_ICON_OPTIONS } from "../listIcons";
import { usePalette } from "../../../shared/design-system/theme";
import { useMobileSession } from "../../../lib/MobileSessionProvider";
import { useListCollection } from "../hooks/useListCollection";

export default function ListsScreen() {
  const { authenticated } = useMobileSession();
  const colors = usePalette();
  const { t, i18n } = useTranslation();
  const {
    listsQuery,
    invitationsQuery,
    acceptInvitation,
    declineInvitation,
    create,
    refresh,
  } = useListCollection();
  const data = listsQuery.data ?? [];
  const invitations = invitationsQuery.data ?? [];
  const { isPending, error } = listsQuery;
  const [sheet, setSheet] = useState(false);
  const [name, setName] = useState("");
  const [newListIcon, setNewListIcon] =
    useState<ShoppingListIcon>("basket.fill");
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const pullToRefresh = async () => {
    setManualRefreshing(true);
    try {
      await refresh();
    } finally {
      setManualRefreshing(false);
    }
  };
  const submitList = () => {
    const listName = name.trim();
    const icon = newListIcon;
    setSheet(false);
    setName("");
    create.mutate(
      { name: listName, icon },
      {
        onError: () => {
          setName(listName);
          setNewListIcon(icon);
          setSheet(true);
        },
      },
    );
  };

  return (
    <SafeAreaView
      style={[styles.screen, { backgroundColor: colors.background }]}
      edges={["top"]}
    >
      <ScreenTransition>
        <FlatList
          data={data}
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl
              refreshing={manualRefreshing}
              onRefresh={() => void pullToRefresh()}
              tintColor={colors.accent}
            />
          }
          contentContainerStyle={styles.content}
          ListHeaderComponent={
            <>
              <View style={styles.header}>
                <View style={styles.headerText}>
                  <BrandMark />
                </View>
                <View style={styles.headerActions}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t("lists.account")}
                    onPress={() => router.push("/account")}
                    style={({ pressed }) => [
                      styles.accountButton,
                      { opacity: pressed ? 0.55 : 1 },
                    ]}
                  >
                    <SymbolView
                      name="person.crop.circle"
                      size={27}
                      tintColor={colors.accent}
                    />
                  </Pressable>
                  <StyledAction
                    symbol="plus"
                    label={t("lists.create")}
                    onPress={() => setSheet(true)}
                  />
                </View>
              </View>
              <Text
                style={[
                  styles.title,
                  { color: colors.ink, marginTop: 24, marginBottom: 8 },
                ]}
              >
                {t("lists.title")}
              </Text>
              <SyncBanner />
              {invitations.length > 0 && (
                <View style={styles.invitations}>
                  <Text
                    style={[styles.sectionLabel, { color: colors.secondary }]}
                  >
                    {t("lists.invitations", { count: invitations.length })}
                  </Text>
                  {invitations.map((invitation) => (
                    <View
                      key={invitation.id}
                      style={[
                        styles.invitationCard,
                        { backgroundColor: colors.accentSoft },
                      ]}
                    >
                      <View style={styles.invitationTop}>
                        <SymbolView
                          name="person.2.fill"
                          size={20}
                          tintColor={colors.accent}
                        />
                        <View style={styles.rowText}>
                          <Text
                            style={[
                              styles.invitationTitle,
                              { color: colors.ink },
                            ]}
                          >
                            {invitation.listName}
                          </Text>
                          <Text
                            style={[
                              styles.rowDetail,
                              { color: colors.secondary },
                            ]}
                          >
                            {t("lists.invitedBy", {
                              name: invitation.invitedByName,
                            })}
                          </Text>
                        </View>
                      </View>
                      <View style={styles.invitationActions}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`${t("lists.decline")} ${invitation.listName}`}
                          onPress={() => void declineInvitation(invitation)}
                          style={({ pressed }) => [
                            styles.invitationButton,
                            { opacity: pressed ? 0.55 : 1 },
                          ]}
                        >
                          <Text
                            style={[
                              styles.invitationSecondary,
                              { color: colors.secondary },
                            ]}
                          >
                            {t("lists.decline")}
                          </Text>
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`${t("lists.join")} ${invitation.listName}`}
                          onPress={() => void acceptInvitation(invitation)}
                          style={({ pressed }) => [
                            styles.invitationButton,
                            styles.joinButton,
                            {
                              backgroundColor: colors.accent,
                              opacity: pressed ? 0.7 : 1,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.invitationPrimary,
                              { color: colors.background },
                            ]}
                          >
                            {t("lists.join")}
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  ))}
                </View>
              )}
              {!isPending && data.length > 0 && (
                <Text
                  style={[styles.sectionLabel, { color: colors.secondary }]}
                >
                  {data.length === 1
                    ? t("lists.yourList")
                    : t("lists.yourLists", { count: data.length })}
                </Text>
              )}
            </>
          }
          ListEmptyComponent={
            isPending ? (
              <View style={styles.empty}>
                <Text style={[styles.emptyTitle, { color: colors.ink }]}>
                  {t(authenticated ? "lists.loading" : "sync.noSavedLists")}
                </Text>
              </View>
            ) : error ? (
              <View style={styles.empty}>
                <Text style={[styles.emptyTitle, { color: colors.ink }]}>
                  {t("lists.loadError")}
                </Text>
                <Text style={[styles.emptyBody, { color: colors.secondary }]}>
                  {error.message}
                </Text>
                <Pressable onPress={() => void listsQuery.refetch()}>
                  <Text style={[styles.retry, { color: colors.accent }]}>
                    {t("common.retry")}
                  </Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.empty}>
                <View
                  style={[
                    styles.emptyIcon,
                    { backgroundColor: colors.accentSoft },
                  ]}
                >
                  <SymbolView
                    name="basket"
                    size={38}
                    tintColor={colors.accent}
                  />
                </View>
                <Text style={[styles.emptyTitle, { color: colors.ink }]}>
                  {t("lists.emptyTitle")}
                </Text>
                <Text style={[styles.emptyBody, { color: colors.secondary }]}>
                  {t("lists.emptyBody")}
                </Text>
                <PressScale
                  onPress={() => setSheet(true)}
                  style={[
                    styles.emptyButton,
                    { backgroundColor: colors.accent },
                  ]}
                >
                  <Text
                    style={[
                      styles.emptyButtonText,
                      { color: colors.background },
                    ]}
                  >
                    {t("lists.create")}
                  </Text>
                </PressScale>
              </View>
            )
          }
          renderItem={({ item, index }) => (
            <PressScale
              onPress={() => {
                if (!item.id.startsWith("pending-"))
                  router.push(`/list/${item.id}`);
              }}
              style={[
                styles.row,
                {
                  backgroundColor: colors.surface,
                  borderBottomColor: colors.line,
                  borderBottomWidth:
                    index === data.length - 1 ? 0 : StyleSheet.hairlineWidth,
                  borderTopLeftRadius: index === 0 ? 18 : 0,
                  borderTopRightRadius: index === 0 ? 18 : 0,
                  borderBottomLeftRadius: index === data.length - 1 ? 18 : 0,
                  borderBottomRightRadius: index === data.length - 1 ? 18 : 0,
                },
              ]}
              accessibilityLabel={`${t("lists.open")} ${item.name}`}
            >
              <View style={styles.rowInner}>
                <View
                  style={[
                    styles.rowIcon,
                    { backgroundColor: colors.accentSoft },
                  ]}
                >
                  <SymbolView
                    name={item.icon ?? "list.bullet"}
                    size={22}
                    tintColor={colors.accent}
                  />
                </View>
                <View style={styles.rowText}>
                  <Text
                    numberOfLines={1}
                    style={[styles.rowTitle, { color: colors.ink }]}
                  >
                    {item.name}
                  </Text>
                  <Text style={[styles.rowDetail, { color: colors.secondary }]}>
                    {item.id.startsWith("pending-")
                      ? t("common.loading")
                      : t(
                          item.role === "member"
                            ? "lists.sharedUpdated"
                            : "lists.updated",
                          {
                            date: new Date(item.updatedAt).toLocaleDateString(
                              i18n.resolvedLanguage,
                              { month: "short", day: "numeric" },
                            ),
                          },
                        )}
                  </Text>
                </View>
                <SymbolView
                  name="chevron.right"
                  size={14}
                  weight="semibold"
                  tintColor={colors.tertiary}
                />
              </View>
            </PressScale>
          )}
        />
        <FormSheet
          visible={sheet}
          title={t("lists.newTitle")}
          action={t("common.create")}
          canSave={!!name.trim() && !create.isPending}
          saving={create.isPending}
          onClose={() => setSheet(false)}
          onSave={submitList}
        >
          <FormField
            label={t("lists.nameLabel")}
            placeholder={t("lists.namePlaceholder")}
            value={name}
            onChangeText={setName}
            autoFocus
            maxLength={100}
            returnKeyType="done"
            onSubmitEditing={() => Keyboard.dismiss()}
          />
          <Text style={[styles.hint, { color: colors.secondary }]}>
            {t("lists.nameHint")}
          </Text>
          <View style={styles.iconPicker}>
            <Text
              style={[
                styles.sectionLabel,
                styles.iconPickerLabel,
                { color: colors.secondary },
              ]}
            >
              {t("lists.iconLabel")}
            </Text>
            <View style={styles.iconGrid}>
              {LIST_ICON_OPTIONS.map((option) => (
                <Pressable
                  key={option.name}
                  accessibilityRole="radio"
                  accessibilityLabel={`${t(`icons.${option.label}`)} ${t("lists.iconLabel").toLocaleLowerCase()}`}
                  accessibilityState={{ checked: newListIcon === option.name }}
                  onPress={() => {
                    setNewListIcon(option.name);
                    void Haptics.selectionAsync();
                  }}
                  style={({ pressed }) => [
                    styles.iconChoice,
                    {
                      backgroundColor:
                        newListIcon === option.name
                          ? colors.accentSoft
                          : colors.surface,
                      borderColor:
                        newListIcon === option.name
                          ? colors.accent
                          : colors.line,
                      opacity: pressed ? 0.72 : 1,
                    },
                  ]}
                >
                  <SymbolView
                    name={option.name}
                    size={22}
                    tintColor={colors.accent}
                  />
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.iconChoiceLabel,
                      { color: colors.secondary },
                    ]}
                  >
                    {t(`icons.${option.label}`)}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        </FormSheet>
      </ScreenTransition>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 40,
    flexGrow: 1,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  headerText: { gap: 2 },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  accountButton: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  eyebrow: { fontSize: 11, fontWeight: "600" },
  title: { fontSize: 28, fontWeight: "600" },
  subtitle: { fontSize: 16, lineHeight: 22, marginTop: 5 },
  sectionLabel: {
    fontSize: 12,
    fontWeight: "600",
    marginTop: 30,
    marginBottom: 10,
    marginLeft: 4,
  },
  invitations: { gap: 9 },
  invitationCard: { borderRadius: 12, padding: 15, gap: 13 },
  invitationTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  invitationTitle: { fontSize: 17, fontWeight: "600" },
  invitationActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 8,
  },
  invitationButton: {
    minHeight: 38,
    paddingHorizontal: 16,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  joinButton: { minWidth: 88 },
  invitationPrimary: { fontSize: 14, fontWeight: "600" },
  invitationSecondary: { fontSize: 14, fontWeight: "600" },
  row: { overflow: "hidden" },
  rowInner: {
    minHeight: 72,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    gap: 14,
  },
  rowIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  rowText: { flex: 1, gap: 3 },
  rowTitle: { fontSize: 16, fontWeight: "500" },
  rowDetail: { fontSize: 14 },
  empty: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
    paddingTop: 110,
    gap: 12,
  },
  emptyIcon: {
    width: 80,
    height: 80,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  emptyTitle: { fontSize: 21, fontWeight: "600", textAlign: "center" },
  emptyBody: {
    fontSize: 15,
    lineHeight: 22,
    textAlign: "center",
    maxWidth: 300,
  },
  iconPicker: { gap: 8 },
  iconPickerLabel: { marginTop: 0, marginBottom: 2, marginLeft: 2 },
  iconGrid: { flexDirection: "row", flexWrap: "wrap", gap: 9 },
  iconChoice: {
    width: "22%",
    minHeight: 68,
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 4,
    paddingVertical: 7,
  },
  iconChoiceLabel: { fontSize: 11, fontWeight: "500" },
  emptyButton: { marginTop: 14, borderRadius: 15, overflow: "hidden" },
  emptyButtonText: {
    fontSize: 16,
    fontWeight: "600",
    paddingHorizontal: 25,
    paddingVertical: 15,
  },
  retry: { fontSize: 16, fontWeight: "600", marginTop: 12 },
  hint: { fontSize: 14, lineHeight: 20, paddingHorizontal: 4 },
});
