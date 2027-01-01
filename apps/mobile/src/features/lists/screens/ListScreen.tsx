import { useMobileSession } from "../../../lib/MobileSessionProvider";
import { ScreenTransition } from "../../../shared/ui/ScreenTransition";
import { useEffect, useRef, useState } from "react";
import {
  ActionSheetIOS,
  Alert,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Swipeable from "react-native-gesture-handler/ReanimatedSwipeable";
import Animated, {
  Easing,
  Extrapolation,
  FadeIn,
  FadeOut,
  interpolate,
  LinearTransition,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  type ShoppingItem,
  type ShoppingList,
  type ShoppingListIcon,
} from "@shoppy/shared";
import { FormField } from "../../../shared/ui/FormField";
import { FormSheet } from "../../../shared/ui/FormSheet";
import { PageHeader } from "../../../shared/ui/PageHeader";
import { SyncBanner } from "../../../shared/ui/SyncBanner";
import { api } from "../../../lib/api";
import { LIST_ICON_OPTIONS } from "../listIcons";
import { usePalette } from "../../../shared/design-system/theme";
import { useListData } from "../hooks/useListData";
import { useItemMutations, type ItemValues } from "../hooks/useItemMutations";
import { listKeys } from "../model/queryKeys";

const listLayout = LinearTransition.duration(220).easing(
  Easing.out(Easing.cubic),
);
const validProductUrl = (value: string) => {
  if (!value.trim()) return true;
  try {
    return ["http:", "https:"].includes(new URL(value.trim()).protocol);
  } catch {
    return false;
  }
};

function AnimatedProgress({
  value,
  color,
  trackColor,
}: {
  value: number;
  color: string;
  trackColor: string;
}) {
  const trackWidth = useSharedValue(0);
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.value = withTiming(value / 100, {
      duration: 320,
      easing: Easing.out(Easing.cubic),
    });
  }, [progress, value]);
  const fillStyle = useAnimatedStyle(() => ({
    width: trackWidth.value * progress.value,
  }));
  return (
    <View
      style={[styles.track, { backgroundColor: trackColor }]}
      onLayout={(event) => {
        trackWidth.value = event.nativeEvent.layout.width;
      }}
    >
      <Animated.View
        style={[styles.progress, { backgroundColor: color }, fillStyle]}
      />
    </View>
  );
}

export function ShoppingListView({ archived = false }: { archived?: boolean }) {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { authenticated } = useMobileSession();
  const colors = usePalette();
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [editor, setEditor] = useState<ShoppingItem | "new" | null>(null);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [quantity, setQuantity] = useState("");
  const [productUrl, setProductUrl] = useState("");
  const [listName, setListName] = useState("");
  const [appearanceVisible, setAppearanceVisible] = useState(false);
  const [appearanceIcon, setAppearanceIcon] =
    useState<ShoppingListIcon>("list.bullet");
  const [savingAppearance, setSavingAppearance] = useState(false);
  const [quickName, setQuickName] = useState("");
  const [quickPending, setQuickPending] = useState(false);
  const [saving, setSaving] = useState(false);
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  const scrollAfterQuickAdd = useRef(false);
  const savingRef = useRef(false);
  const quickPendingRef = useRef(false);
  const {
    list,
    activeQuery,
    archivedQuery,
    currentQuery,
    items,
    groups,
    displayGroups,
    usedCategories,
    commonCategories,
  } = useListData(id, archived);
  const itemMutations = useItemMutations(id);
  const listAccent = colors.accent;
  const pageTitle = archived
    ? t("list.archivedTitle")
    : (list?.name ?? t("lists.title"));
  const scrollY = useSharedValue(0);
  const handleScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.value = event.contentOffset.y;
    },
  });
  const compactTitleStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [24, 76], [0, 1], Extrapolation.CLAMP),
    transform: [
      {
        translateY: interpolate(
          scrollY.value,
          [24, 76],
          [5, 0],
          Extrapolation.CLAMP,
        ),
      },
    ],
  }));
  const largeTitleStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [0, 64], [1, 0], Extrapolation.CLAMP),
    transform: [
      {
        translateY: interpolate(
          scrollY.value,
          [0, 64],
          [0, -10],
          Extrapolation.CLAMP,
        ),
      },
    ],
  }));
  const { isPending, error } = currentQuery;
  const completed = items.filter((item) => !!item.completedAt).length;
  const categoryLabel = (value: string) =>
    value === "Other items"
      ? t("list.otherItems")
      : t(`categories.${value}`, { defaultValue: value });
  const listsKey = listKeys.all;
  const pullToRefresh = async () => {
    setManualRefreshing(true);
    try {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: listKeys.allItems(id) }),
        queryClient.invalidateQueries({ queryKey: listsKey }),
      ]);
    } finally {
      setManualRefreshing(false);
    }
  };
  const openEditor = (item: ShoppingItem | "new") => {
    setEditor(item);
    setName(item === "new" ? "" : item.name);
    setCategory(item === "new" ? "" : (item.category ?? ""));
    setDescription(item === "new" ? "" : (item.description ?? ""));
    setQuantity(item === "new" ? "" : (item.quantity ?? ""));
    setProductUrl(item === "new" ? "" : (item.productUrl ?? ""));
  };
  const selectCategory = (value: string) => {
    if (value.toLocaleLowerCase() === category.toLocaleLowerCase()) return;
    void Haptics.selectionAsync();
    setCategory(value);
  };
  const saveItem = async () => {
    if (!editor || !name.trim() || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    const edited = editor;
    const values: ItemValues = {
      name: name.trim(),
      category: category.trim() || null,
      description: description.trim() || null,
      quantity: quantity.trim() || null,
      productUrl: productUrl.trim() || null,
    };
    setEditor(null);
    try {
      if (edited === "new") {
        if (!(await itemMutations.create(values))) setEditor(edited);
      } else {
        const saved = await itemMutations.update(edited, values);
        if (!saved) {
          setEditor(edited);
          return;
        }
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };
  const toggleCompleted = async (item: ShoppingItem) => {
    void Haptics.selectionAsync();
    await itemMutations.toggleComplete(item);
  };
  const addQuickItem = async () => {
    const value = quickName.trim();
    if (!value || quickPendingRef.current) return;
    void Haptics.selectionAsync();
    quickPendingRef.current = true;
    setQuickName("");
    setQuickPending(true);
    try {
      scrollAfterQuickAdd.current = true;
      if (
        !(await itemMutations.create({
          name: value,
          category: null,
          description: null,
          quantity: null,
          productUrl: null,
        }))
      )
        setQuickName(value);
    } finally {
      quickPendingRef.current = false;
      setQuickPending(false);
    }
  };
  const deleteList = async () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    await queryClient.cancelQueries({ queryKey: listsKey });
    const previous = queryClient
      .getQueryData<ShoppingList[]>(listsKey)
      ?.find((entry) => entry.id === id);
    queryClient.setQueryData<ShoppingList[]>(listsKey, (current = []) =>
      current.filter((entry) => entry.id !== id),
    );
    router.back();
    try {
      await api.deleteList(id);
    } catch (error) {
      if (previous)
        queryClient.setQueryData<ShoppingList[]>(listsKey, (current = []) => [
          previous,
          ...current,
        ]);
      Alert.alert(
        t("list.deleteError"),
        error instanceof Error ? error.message : t("common.retry"),
      );
    }
  };
  const confirmDeleteList = () =>
    Alert.alert(t("list.deleteTitle"), t("list.deleteMessage"), [
      { text: t("common.cancel") },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: () => void deleteList(),
      },
    ]);
  const confirmDeleteItem = (item: ShoppingItem) =>
    Alert.alert(t("list.removeItemTitle"), item.name, [
      { text: t("common.cancel") },
      {
        text: t("common.remove"),
        style: "destructive",
        onPress: () => {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          void itemMutations.remove(item);
        },
      },
    ]);
  const clearArchived = async () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    await itemMutations.clearArchived();
  };
  const confirmClearArchived = () =>
    Alert.alert(
      t("list.clearArchived"),
      t("list.clearArchivedMessage", {
        count: archivedQuery.data?.length ?? 0,
      }),
      [
        { text: t("common.cancel") },
        {
          text: t("list.removeAll"),
          style: "destructive",
          onPress: () => void clearArchived(),
        },
      ],
    );
  const archiveItem = async (item: ShoppingItem) => {
    void Haptics.selectionAsync();
    await itemMutations.archive(item);
  };
  const restoreItem = async (item: ShoppingItem) => {
    void Haptics.selectionAsync();
    await itemMutations.restore(item);
  };
  const archiveCompleted = async () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    await itemMutations.archiveCompleted();
  };
  const openAppearancePicker = () => {
    if (list?.role !== "owner") return;
    setListName(list.name);
    setAppearanceIcon(list.icon ?? "list.bullet");
    setAppearanceVisible(true);
    void Haptics.selectionAsync();
  };
  const saveAppearance = async () => {
    if (!list || list.role !== "owner" || savingAppearance) return;
    setSavingAppearance(true);
    await queryClient.cancelQueries({ queryKey: listsKey });
    const previous = queryClient.getQueryData<ShoppingList[]>(listsKey);
    const updatedAt = new Date().toISOString();
    const nextName = listName.trim();
    queryClient.setQueryData<ShoppingList[]>(listsKey, (current = []) =>
      current.map((entry) =>
        entry.id === id
          ? { ...entry, name: nextName, icon: appearanceIcon, updatedAt }
          : entry,
      ),
    );
    try {
      const saved = await api.updateList(id, {
        name: nextName,
        icon: appearanceIcon,
      });
      queryClient.setQueryData<ShoppingList[]>(listsKey, (current = []) =>
        current.map((entry) => (entry.id === id ? saved : entry)),
      );
      setAppearanceVisible(false);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      if (previous) queryClient.setQueryData(listsKey, previous);
      Alert.alert(
        t("list.updateError"),
        error instanceof Error ? error.message : t("common.retry"),
      );
    } finally {
      setSavingAppearance(false);
    }
  };
  const showListOptions = () => {
    const doneCount =
      activeQuery.data?.filter((item) => !!item.completedAt).length ?? 0;
    const archiveOption = t("list.archiveCompleted", { count: doneCount });
    const options = [
      t("common.cancel"),
      t("list.archivedItems"),
      ...(doneCount ? [archiveOption] : []),
      t("list.peopleSharing"),
      ...(list?.role === "member"
        ? []
        : [t("list.settings"), t("common.delete")]),
    ];
    ActionSheetIOS.showActionSheetWithOptions(
      {
        options,
        cancelButtonIndex: 0,
        destructiveButtonIndex:
          options.indexOf(t("common.delete")) >= 0
            ? options.indexOf(t("common.delete"))
            : undefined,
        title: list?.name,
      },
      (choice) => {
        const action = options[choice];
        if (action === t("list.archivedItems"))
          router.push(`/list/${id}/archived`);
        if (action === archiveOption) void archiveCompleted();
        if (action === t("list.peopleSharing"))
          router.push(`/list/${id}/sharing`);
        if (action === t("list.settings")) openAppearancePicker();
        if (action === t("common.delete")) confirmDeleteList();
      },
    );
  };
  const showItemOptions = (item: ShoppingItem) => {
    const options = archived
      ? [t("common.cancel"), t("list.restore"), t("common.remove")]
      : item.completedAt
        ? [
            t("common.cancel"),
            t("list.edit"),
            t("list.archive"),
            t("common.remove"),
          ]
        : [t("common.cancel"), t("list.edit"), t("common.remove")];
    ActionSheetIOS.showActionSheetWithOptions(
      {
        options,
        cancelButtonIndex: 0,
        destructiveButtonIndex: options.length - 1,
        title: item.name,
      },
      (choice) => {
        const selected = options[choice];
        if (selected === t("list.edit")) openEditor(item);
        if (selected === t("list.archive")) void archiveItem(item);
        if (selected === t("list.restore")) void restoreItem(item);
        if (selected === t("common.remove")) confirmDeleteItem(item);
      },
    );
  };
  return (
    <SafeAreaView
      style={[styles.screen, { backgroundColor: colors.background }]}
      edges={["top"]}
    >
      <ScreenTransition>
        <PageHeader
          title={pageTitle}
          backLabel={archived ? "List" : "Lists"}
          titleContent={
            <Animated.Text
              numberOfLines={1}
              style={[
                styles.compactTitle,
                { color: colors.ink },
                compactTitleStyle,
              ]}
            >
              {pageTitle}
            </Animated.Text>
          }
          actions={
            <View
              style={[
                styles.headerActions,
                { backgroundColor: colors.surface },
              ]}
            >
              {!archived && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("list.addItem")}
                  onPressIn={() => void Haptics.selectionAsync()}
                  onPress={() => openEditor("new")}
                  style={({ pressed }) => [
                    styles.headerPlus,
                    {
                      backgroundColor: pressed
                        ? colors.accentSoft
                        : "transparent",
                      transform: [{ scale: pressed ? 0.88 : 1 }],
                    },
                  ]}
                >
                  <SymbolView
                    name="plus"
                    size={20}
                    weight="medium"
                    tintColor={listAccent}
                  />
                </Pressable>
              )}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  archived ? t("list.removeAll") : t("list.options")
                }
                disabled={archived && items.length === 0}
                onPressIn={() => void Haptics.selectionAsync()}
                onPress={archived ? confirmClearArchived : showListOptions}
                style={({ pressed }) => [
                  styles.headerMore,
                  {
                    backgroundColor: pressed
                      ? colors.accentSoft
                      : "transparent",
                    opacity: archived && items.length === 0 ? 0.35 : 1,
                    transform: [{ scale: pressed ? 0.88 : 1 }],
                  },
                ]}
              >
                <SymbolView
                  name={archived ? "trash" : "ellipsis"}
                  size={20}
                  weight="semibold"
                  tintColor={archived ? colors.destructive : listAccent}
                />
              </Pressable>
            </View>
          }
        />
        <Animated.ScrollView
          ref={scrollRef}
          onScroll={handleScroll}
          scrollEventThrottle={16}
          style={styles.screen}
          contentInsetAdjustmentBehavior="never"
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          refreshControl={
            <RefreshControl
              refreshing={manualRefreshing}
              onRefresh={() => void pullToRefresh()}
              tintColor={colors.accent}
            />
          }
          contentContainerStyle={styles.content}
          onContentSizeChange={() => {
            if (scrollAfterQuickAdd.current) {
              scrollAfterQuickAdd.current = false;
              scrollRef.current?.scrollToEnd({ animated: true });
            }
          }}
        >
          <Animated.Text
            numberOfLines={1}
            style={[styles.largeTitle, { color: colors.ink }, largeTitleStyle]}
          >
            {pageTitle}
          </Animated.Text>
          <SyncBanner />
          <View
            style={[styles.summary, { backgroundColor: colors.accentSoft }]}
          >
            <View style={styles.summaryTop}>
              <View>
                <Text style={[styles.summaryLabel, { color: listAccent }]}>
                  {archived ? t("list.history") : t("list.progress")}
                </Text>
                <Text style={[styles.summaryNumber, { color: colors.ink }]}>
                  {archived
                    ? t("list.archivedCount", { count: items.length })
                    : items.length
                      ? t("list.progressCount", {
                          completed,
                          total: items.length,
                        })
                      : t("list.ready")}
                </Text>
              </View>
              <SymbolView
                name={archived ? "archivebox" : (list?.icon ?? "basket.fill")}
                size={27}
                tintColor={archived ? colors.accent : listAccent}
              />
            </View>
            {!archived && (
              <AnimatedProgress
                value={
                  items.length
                    ? Math.round((completed / items.length) * 100)
                    : 0
                }
                color={listAccent}
                trackColor={colors.line}
              />
            )}
          </View>
          {isPending ? (
            <Text style={[styles.message, { color: colors.secondary }]}>
              {t(authenticated ? "list.loadingItems" : "sync.noSavedItems")}
            </Text>
          ) : error && !currentQuery.data ? (
            <View style={[styles.empty, { marginTop: 16 }]}>
              <Text style={[styles.emptyTitle, { color: colors.ink }]}>
                {t("list.loadError")}
              </Text>
              <Text style={[styles.emptyBody, { color: colors.secondary }]}>
                {error.message}
              </Text>
            </View>
          ) : archived && groups.length === 0 ? (
            <Animated.View
              entering={FadeIn.duration(180)}
              style={[styles.empty, { marginTop: 16 }]}
            >
              <View
                style={[
                  styles.emptyIcon,
                  { backgroundColor: colors.accentSoft },
                ]}
              >
                <SymbolView
                  name="archivebox"
                  size={36}
                  tintColor={colors.accent}
                />
              </View>
              <Text style={[styles.emptyTitle, { color: colors.ink }]}>
                {t("list.loadNothingArchived")}
              </Text>
              <Text style={[styles.emptyBody, { color: colors.secondary }]}>
                {t("list.archivedHint")}
              </Text>
            </Animated.View>
          ) : (
            displayGroups.map((group) => (
              <Animated.View
                key={group.title}
                layout={listLayout}
                exiting={FadeOut.duration(160)}
                style={styles.group}
              >
                <Text style={[styles.groupTitle, { color: colors.secondary }]}>
                  {categoryLabel(group.title).toLocaleUpperCase()}
                </Text>
                <View
                  style={[
                    styles.groupSurface,
                    { backgroundColor: colors.surface },
                  ]}
                >
                  {group.data.map((item, index) => (
                    <Animated.View
                      key={item.id}
                      layout={listLayout}
                      exiting={FadeOut.duration(140)}
                    >
                      <Swipeable
                        enabled={!item.id.startsWith("pending-")}
                        friction={1.5}
                        leftThreshold={32}
                        rightThreshold={40}
                        overshootLeft={false}
                        overshootRight={false}
                        containerStyle={
                          index > 0
                            ? {
                                borderTopWidth: StyleSheet.hairlineWidth,
                                borderTopColor: colors.line,
                              }
                            : undefined
                        }
                        renderLeftActions={(
                          _progress,
                          _translation,
                          methods,
                        ) => (
                          <SwipeAction
                            label={
                              archived
                                ? t("list.restore")
                                : item.completedAt
                                  ? t("list.undo")
                                  : t("list.completed")
                            }
                            symbol={
                              archived
                                ? "arrow.uturn.backward"
                                : item.completedAt
                                  ? "arrow.uturn.backward"
                                  : "checkmark"
                            }
                            background={listAccent}
                            onPress={() => {
                              methods.close();
                              if (archived) void restoreItem(item);
                              else void toggleCompleted(item);
                            }}
                          />
                        )}
                        renderRightActions={(
                          _progress,
                          _translation,
                          methods,
                        ) => (
                          <View style={styles.swipeActions}>
                            {!archived && !!item.completedAt && (
                              <SwipeAction
                                label={t("list.archive")}
                                symbol="archivebox"
                                background="#557B9D"
                                onPress={() => {
                                  methods.close();
                                  void archiveItem(item);
                                }}
                              />
                            )}
                            <SwipeAction
                              label={t("common.remove")}
                              symbol="trash"
                              background={colors.destructive}
                              onPress={() => {
                                methods.close();
                                confirmDeleteItem(item);
                              }}
                            />
                          </View>
                        )}
                      >
                        <View
                          style={[
                            styles.itemRow,
                            { backgroundColor: colors.surface },
                          ]}
                        >
                          {!archived && (
                            <Pressable
                              accessibilityRole="checkbox"
                              accessibilityState={{
                                checked: !!item.completedAt,
                              }}
                              accessibilityLabel={t("list.checkAction", {
                                name: item.name,
                                state: item.completedAt
                                  ? t("list.incomplete")
                                  : t("list.completed"),
                              })}
                              hitSlop={8}
                              disabled={item.id.startsWith("pending-")}
                              onPress={() => void toggleCompleted(item)}
                              style={styles.check}
                            >
                              <SymbolView
                                name={
                                  item.completedAt
                                    ? "checkmark.circle.fill"
                                    : "circle"
                                }
                                size={26}
                                tintColor={
                                  item.completedAt
                                    ? listAccent
                                    : colors.tertiary
                                }
                              />
                            </Pressable>
                          )}
                          {archived && (
                            <SymbolView
                              name="archivebox"
                              size={19}
                              tintColor={colors.tertiary}
                              style={styles.archivedIcon}
                            />
                          )}
                          <Pressable
                            style={styles.itemText}
                            disabled={item.id.startsWith("pending-")}
                            onPress={() =>
                              archived
                                ? showItemOptions(item)
                                : openEditor(item)
                            }
                          >
                            <Text
                              style={[
                                styles.itemName,
                                {
                                  color: item.completedAt
                                    ? colors.secondary
                                    : colors.ink,
                                },
                                !!item.completedAt && styles.completed,
                              ]}
                            >
                              {item.name}
                              {item.quantity ? ` · ${item.quantity}` : ""}
                            </Text>
                            {!!item.description && (
                              <Text
                                style={[
                                  styles.itemDetail,
                                  { color: colors.secondary },
                                ]}
                              >
                                {item.description}
                              </Text>
                            )}
                          </Pressable>
                          {!!item.productUrl && (
                            <Pressable
                              accessibilityRole="link"
                              accessibilityLabel={t("list.openProductLink", {
                                name: item.name,
                              })}
                              hitSlop={8}
                              onPress={() =>
                                void Linking.openURL(item.productUrl!)
                              }
                              style={styles.more}
                            >
                              <SymbolView
                                name="link"
                                size={18}
                                tintColor={listAccent}
                              />
                            </Pressable>
                          )}
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={t("list.itemAction", {
                              name: item.name,
                            })}
                            hitSlop={8}
                            disabled={item.id.startsWith("pending-")}
                            onPress={() => showItemOptions(item)}
                            style={styles.more}
                          >
                            <SymbolView
                              name="ellipsis"
                              size={20}
                              tintColor={colors.secondary}
                            />
                          </Pressable>
                        </View>
                      </Swipeable>
                    </Animated.View>
                  ))}
                  {!archived && group.title === "Other items" && (
                    <View
                      style={[
                        styles.quickAdd,
                        group.data.length > 0 && {
                          borderTopWidth: StyleSheet.hairlineWidth,
                          borderTopColor: colors.line,
                        },
                      ]}
                    >
                      <View style={styles.quickIcon}>
                        <SymbolView
                          name="plus.circle.fill"
                          size={26}
                          tintColor={listAccent}
                        />
                      </View>
                      <TextInput
                        value={quickName}
                        onChangeText={setQuickName}
                        onFocus={() =>
                          requestAnimationFrame(() =>
                            scrollRef.current?.scrollToEnd({ animated: true }),
                          )
                        }
                        placeholder={t("list.addItemPlaceholder")}
                        placeholderTextColor={colors.tertiary}
                        returnKeyType="done"
                        onSubmitEditing={() => void addQuickItem()}
                        blurOnSubmit={false}
                        editable={!quickPending}
                        style={[styles.quickInput, { color: colors.ink }]}
                        accessibilityLabel={t("list.addItemPlaceholder")}
                      />
                      {!!quickName.trim() && (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={t("list.addItem")}
                          onPress={() => void addQuickItem()}
                          style={({ pressed }) => [
                            styles.quickSubmit,
                            {
                              backgroundColor: pressed
                                ? colors.accentSoft
                                : "transparent",
                              transform: [{ scale: pressed ? 0.88 : 1 }],
                            },
                          ]}
                        >
                          <SymbolView
                            name="arrow.up.circle.fill"
                            size={28}
                            tintColor={listAccent}
                          />
                        </Pressable>
                      )}
                    </View>
                  )}
                </View>
              </Animated.View>
            ))
          )}
          <FormSheet
            visible={!!editor}
            title={t(editor === "new" ? "list.addTitle" : "list.editTitle")}
            action={t(editor === "new" ? "list.addItem" : "common.save")}
            canSave={!!name.trim() && !saving && validProductUrl(productUrl)}
            saving={saving}
            onClose={() => setEditor(null)}
            onSave={() => void saveItem()}
          >
            <FormField
              label={t("list.item")}
              placeholder={t("list.itemPlaceholder")}
              value={name}
              onChangeText={setName}
              autoFocus
              maxLength={160}
              returnKeyType="next"
            />
            <FormField
              label={t("list.quantity")}
              placeholder={t("list.quantityPlaceholder")}
              value={quantity}
              onChangeText={setQuantity}
              maxLength={40}
            />
            <FormField
              label={t("list.description")}
              placeholder={t("list.descriptionPlaceholder")}
              value={description}
              onChangeText={setDescription}
              maxLength={200}
            />
            <FormField
              label={t("list.productUrl")}
              placeholder={t("list.productUrlPlaceholder")}
              value={productUrl}
              onChangeText={setProductUrl}
              maxLength={2000}
            />
            <FormField
              label={t("list.category")}
              placeholder={t("list.categoryPlaceholder")}
              value={category}
              onChangeText={setCategory}
              maxLength={80}
            />
            {!!usedCategories.length && (
              <View style={styles.suggestions}>
                <Text
                  style={[styles.suggestionLabel, { color: colors.secondary }]}
                >
                  {t("list.yourCategories")}
                </Text>
                <View style={styles.chips}>
                  {usedCategories.map((value) => (
                    <Pressable
                      key={value}
                      accessibilityRole="button"
                      accessibilityState={{
                        selected:
                          category.toLocaleLowerCase() ===
                          value.toLocaleLowerCase(),
                      }}
                      onPress={() => selectCategory(value)}
                      style={[
                        styles.chip,
                        {
                          backgroundColor:
                            category.toLocaleLowerCase() ===
                            value.toLocaleLowerCase()
                              ? listAccent
                              : colors.accentSoft,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          {
                            color:
                              category.toLocaleLowerCase() ===
                              value.toLocaleLowerCase()
                                ? colors.background
                                : listAccent,
                          },
                        ]}
                      >
                        {categoryLabel(value)}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            )}
            {!!commonCategories.length && (
              <View style={styles.suggestions}>
                <Text
                  style={[styles.suggestionLabel, { color: colors.secondary }]}
                >
                  {t("list.commonCategories")}
                </Text>
                <View style={styles.chips}>
                  {commonCategories.map((value) => (
                    <Pressable
                      key={value}
                      accessibilityRole="button"
                      accessibilityState={{
                        selected:
                          category.toLocaleLowerCase() ===
                          value.toLocaleLowerCase(),
                      }}
                      onPress={() => selectCategory(value)}
                      style={[
                        styles.chip,
                        {
                          backgroundColor:
                            category.toLocaleLowerCase() ===
                            value.toLocaleLowerCase()
                              ? listAccent
                              : colors.accentSoft,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          {
                            color:
                              category.toLocaleLowerCase() ===
                              value.toLocaleLowerCase()
                                ? colors.background
                                : listAccent,
                          },
                        ]}
                      >
                        {categoryLabel(value)}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            )}
          </FormSheet>
          <FormSheet
            visible={appearanceVisible}
            title={t("list.settings")}
            action={t("common.save")}
            saving={savingAppearance}
            canSave={!!listName.trim() && !savingAppearance}
            onClose={() => setAppearanceVisible(false)}
            onSave={() => void saveAppearance()}
          >
            <FormField
              label={t("list.name")}
              value={listName}
              onChangeText={setListName}
              maxLength={100}
            />
            <View
              style={[
                styles.appearancePreview,
                { backgroundColor: colors.surface },
              ]}
            >
              <View
                style={[
                  styles.appearancePreviewIcon,
                  { backgroundColor: colors.accentSoft },
                ]}
              >
                <SymbolView
                  name={appearanceIcon}
                  size={25}
                  tintColor={colors.accent}
                />
              </View>
              <View style={styles.appearancePreviewText}>
                <Text
                  numberOfLines={1}
                  style={[styles.appearancePreviewName, { color: colors.ink }]}
                >
                  {listName || t("list.name")}
                </Text>
                <Text
                  style={[
                    styles.appearancePreviewHint,
                    { color: colors.secondary },
                  ]}
                >
                  {t("list.preview")}
                </Text>
              </View>
            </View>
            <View style={styles.appearanceSection}>
              <Text
                style={[styles.suggestionLabel, { color: colors.secondary }]}
              >
                {t("list.icon")}
              </Text>
              <View style={styles.appearanceGrid}>
                {LIST_ICON_OPTIONS.map((option) => (
                  <Pressable
                    key={option.name}
                    accessibilityRole="button"
                    accessibilityLabel={`${t(`icons.${option.label}`)} ${t("list.icon").toLocaleLowerCase()}`}
                    accessibilityState={{
                      selected: appearanceIcon === option.name,
                    }}
                    onPress={() => {
                      setAppearanceIcon(option.name);
                      void Haptics.selectionAsync();
                    }}
                    style={({ pressed }) => [
                      styles.iconOption,
                      {
                        backgroundColor:
                          appearanceIcon === option.name
                            ? colors.accentSoft
                            : colors.surface,
                        borderColor:
                          appearanceIcon === option.name
                            ? colors.accent
                            : colors.line,
                        opacity: pressed ? 0.75 : 1,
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
                        styles.iconOptionLabel,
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
        </Animated.ScrollView>
      </ScreenTransition>
    </SafeAreaView>
  );
}

function SwipeAction({
  label,
  symbol,
  background,
  onPress,
}: {
  label: string;
  symbol: SymbolViewProps["name"];
  background: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.swipeAction,
        { backgroundColor: background, opacity: pressed ? 0.75 : 1 },
      ]}
    >
      <SymbolView name={symbol} size={21} tintColor="#FFFFFF" />
      <Text style={styles.swipeLabel}>{label}</Text>
    </Pressable>
  );
}

export default function ShoppingListScreen() {
  return <ShoppingListView />;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 56 },
  compactTitle: {
    flex: 1,
    fontSize: 17,
    fontWeight: "600",
    textAlign: "center",
  },
  largeTitle: {
    fontSize: 28,
    lineHeight: 40,
    fontWeight: "600",
    marginBottom: 16,
  },
  headerActions: {
    width: 96,
    height: 44,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    overflow: "hidden",
  },
  headerPlus: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
  },
  headerMore: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
  },
  summary: { borderRadius: 12, padding: 18, gap: 16 },
  summaryTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  summaryLabel: { fontSize: 11, fontWeight: "600", marginBottom: 7 },
  summaryNumber: { fontSize: 22, fontWeight: "600" },
  track: { height: 6, borderRadius: 3, overflow: "hidden" },
  progress: { height: 6, borderRadius: 3 },
  group: { marginTop: 16 },
  groupTitle: {
    fontSize: 12,
    fontWeight: "600",
    marginLeft: 5,
    marginBottom: 8,
  },
  groupSurface: { borderRadius: 12, overflow: "hidden" },
  itemRow: {
    minHeight: 64,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    gap: 10,
  },
  check: {
    width: 34,
    height: 48,
    justifyContent: "center",
    alignItems: "center",
  },
  archivedIcon: { marginHorizontal: 7 },
  itemText: {
    flex: 1,
    minHeight: 62,
    justifyContent: "center",
    paddingVertical: 8,
  },
  itemName: { fontSize: 17, fontWeight: "500" },
  itemDetail: { fontSize: 13, marginTop: 3 },
  completed: { textDecorationLine: "line-through" },
  more: {
    width: 33,
    height: 48,
    justifyContent: "center",
    alignItems: "center",
  },
  message: { fontSize: 15, textAlign: "center", marginTop: 75 },
  empty: {
    alignItems: "center",
    paddingHorizontal: 25,
    paddingTop: 95,
    gap: 12,
  },
  emptyIcon: {
    width: 76,
    height: 76,
    borderRadius: 23,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
  },
  emptyTitle: { fontSize: 21, fontWeight: "600", textAlign: "center" },
  emptyBody: { fontSize: 15, lineHeight: 22, textAlign: "center" },
  suggestions: { gap: 11, marginTop: 6 },
  suggestionLabel: { fontSize: 12, fontWeight: "600" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { paddingHorizontal: 13, paddingVertical: 8, borderRadius: 12 },
  chipText: { fontSize: 14, fontWeight: "600" },
  appearancePreview: {
    minHeight: 76,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    gap: 13,
  },
  appearancePreviewIcon: {
    width: 46,
    height: 46,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  appearancePreviewText: { flex: 1, gap: 3 },
  appearancePreviewName: { fontSize: 17, fontWeight: "600" },
  appearancePreviewHint: { fontSize: 13 },
  appearanceSection: { gap: 12 },
  appearanceGrid: { flexDirection: "row", flexWrap: "wrap", gap: 9 },
  iconOption: {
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
  iconOptionLabel: { fontSize: 11, fontWeight: "500" },
  quickAdd: {
    minHeight: 64,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    gap: 10,
  },
  quickIcon: {
    width: 34,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  quickInput: { flex: 1, minHeight: 62, fontSize: 17, paddingVertical: 8 },
  quickSubmit: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  swipeActions: { flexDirection: "row", height: "100%" },
  swipeAction: {
    width: 80,
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  swipeLabel: { fontSize: 12, fontWeight: "600", color: "#FFFFFF" },
});
