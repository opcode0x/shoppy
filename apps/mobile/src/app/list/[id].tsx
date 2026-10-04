import { useMemo, useRef, useState } from "react";
import { ActionSheetIOS, Alert, LayoutAnimation, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Swipeable from "react-native-gesture-handler/ReanimatedSwipeable";
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { COMMON_SHOPPING_CATEGORIES, type ShoppingItem, type ShoppingList } from "@shoppy/shared";
import { FormField } from "../../components/FormField";
import { FormSheet } from "../../components/FormSheet";
import { PageHeader } from "../../components/PageHeader";
import { SyncBanner } from "../../components/SyncBanner";
import { api } from "../../lib/api";
import { usePalette } from "../../ui/theme";

function withItem(current: ShoppingItem[] = [], item: ShoppingItem) {
  if (current.some((entry) => entry.id === item.id)) return current.map((entry) => entry.id === item.id ? item : entry);
  return [...current, item].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

function withoutItem(current: ShoppingItem[] = [], itemId: string) {
  return current.filter((entry) => entry.id !== itemId);
}

export function ShoppingListView({ archived = false }: { archived?: boolean }) {
  const { id } = useLocalSearchParams<{ id: string }>();
  const colors = usePalette();
  const queryClient = useQueryClient();
  const [editor, setEditor] = useState<ShoppingItem | "new" | null>(null);
  const [rename, setRename] = useState(false);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [quantity, setQuantity] = useState("");
  const [listName, setListName] = useState("");
  const [quickName, setQuickName] = useState("");
  const [quickPending, setQuickPending] = useState(false);
  const [saving, setSaving] = useState(false);
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  const scrollAfterQuickAdd = useRef(false);
  const savingRef = useRef(false);
  const quickPendingRef = useRef(false);
  const pendingItems = useRef(new Set<string>());
  const clearingArchived = useRef(false);
  const archivingCompleted = useRef(false);
  const { data: lists = [] } = useQuery({ queryKey: ["lists"], queryFn: api.lists });
  const list = lists.find((entry) => entry.id === id);
  const activeQuery = useQuery({ queryKey: ["items", id, false], queryFn: () => api.items(id, false), enabled: !!id, refetchInterval: 60_000 });
  const archivedQuery = useQuery({ queryKey: ["items", id, true], queryFn: () => api.items(id, true), enabled: !!id, refetchInterval: 60_000 });
  const currentQuery = archived ? archivedQuery : activeQuery;
  const { data: items = [], isPending, error } = currentQuery;
  const completed = items.filter((item) => !!item.completedAt).length;
  const groups = useMemo(() => {
    const byCategory = new Map<string, ShoppingItem[]>();
    for (const item of items) {
      const key = item.category?.trim() || "Other items";
      byCategory.set(key, [...(byCategory.get(key) ?? []), item]);
    }
    return [...byCategory.entries()].sort(([a], [b]) => a === "Other items" ? 1 : b === "Other items" ? -1 : a.localeCompare(b)).map(([title, data]) => ({ title, data }));
  }, [items]);
  const displayGroups = archived ? groups : [
    ...groups.filter((group) => group.title !== "Other items"),
    { title: "Other items", data: groups.find((group) => group.title === "Other items")?.data ?? [] },
  ];
  const usedCategories = useMemo(() => {
    const counts = new Map<string, { name: string; count: number }>();
    for (const item of [...(activeQuery.data ?? []), ...(archivedQuery.data ?? [])]) {
      const name = item.category?.trim();
      if (!name) continue;
      const key = name.toLocaleLowerCase();
      const previous = counts.get(key);
      counts.set(key, { name: previous?.name ?? name, count: (previous?.count ?? 0) + 1 });
    }
    return [...counts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).map((entry) => entry.name);
  }, [activeQuery.data, archivedQuery.data]);
  const commonCategories = COMMON_SHOPPING_CATEGORIES.filter((value) => !usedCategories.some((used) => used.toLocaleLowerCase() === value.toLocaleLowerCase()));
  const activeKey = ["items", id, false] as const;
  const archivedKey = ["items", id, true] as const;
  const listsKey = ["lists"] as const;
  const refreshLists = () => { void queryClient.invalidateQueries({ queryKey: listsKey }); };
  const pullToRefresh = async () => {
    setManualRefreshing(true);
    try { await Promise.all([queryClient.invalidateQueries({ queryKey: ["items", id] }), queryClient.invalidateQueries({ queryKey: ["lists"] })]); }
    finally { setManualRefreshing(false); }
  };
  const mutateItem = async (item: ShoppingItem, targetArchived: boolean | null, optimistic: ShoppingItem | null, send: () => Promise<ShoppingItem | void>, errorTitle: string) => {
    if (pendingItems.current.has(item.id) || clearingArchived.current) return false;
    pendingItems.current.add(item.id);
    const sourceArchived = !!item.archivedAt;
    const sourceKey = sourceArchived ? archivedKey : activeKey;
    const targetKey = targetArchived === null ? null : targetArchived ? archivedKey : activeKey;
    try {
      await queryClient.cancelQueries({ queryKey: ["items", id] });
      if (targetArchived === sourceArchived && optimistic) {
        queryClient.setQueryData<ShoppingItem[]>(sourceKey, (current) => withItem(current, optimistic));
      } else {
        if (targetArchived === null) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
        queryClient.setQueryData<ShoppingItem[]>(sourceKey, (current) => withoutItem(current, item.id));
        if (targetKey && optimistic) queryClient.setQueryData<ShoppingItem[]>(targetKey, (current) => withItem(current, optimistic));
      }
      const result = await send();
      if (result && targetKey) queryClient.setQueryData<ShoppingItem[]>(targetKey, (current) => withItem(current, result));
      refreshLists();
      return true;
    } catch (error) {
      if (targetKey && targetArchived !== sourceArchived) queryClient.setQueryData<ShoppingItem[]>(targetKey, (current) => withoutItem(current, item.id));
      if (targetArchived === null) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      queryClient.setQueryData<ShoppingItem[]>(sourceKey, (current) => withItem(current, item));
      Alert.alert(errorTitle, error instanceof Error ? error.message : "Please try again.");
      return false;
    } finally { pendingItems.current.delete(item.id); }
  };
  const openEditor = (item: ShoppingItem | "new") => {
    setEditor(item); setName(item === "new" ? "" : item.name); setCategory(item === "new" ? "" : item.category ?? ""); setQuantity(item === "new" ? "" : item.quantity ?? "");
  };
  const selectCategory = (value: string) => {
    if (value.toLocaleLowerCase() === category.toLocaleLowerCase()) return;
    void Haptics.selectionAsync();
    setCategory(value);
  };
  const saveItem = async () => {
    if (!editor || !name.trim() || savingRef.current) return;
    savingRef.current = true; setSaving(true);
    const edited = editor;
    const values = { name: name.trim(), category: category.trim() || null, quantity: quantity.trim() || null };
    setEditor(null);
    try {
      if (edited === "new") {
        await queryClient.cancelQueries({ queryKey: activeKey });
        const date = new Date().toISOString();
        const tempId = `pending-${Date.now()}`;
        queryClient.setQueryData<ShoppingItem[]>(activeKey, (current) => withItem(current, { id: tempId, listId: id, ...values, completedAt: null, archivedAt: null, createdAt: date, updatedAt: date }));
        try {
          const created = await api.addItem(id, values.name, values.category ?? "", values.quantity ?? "");
          queryClient.setQueryData<ShoppingItem[]>(activeKey, (current) => withItem(withoutItem(current, tempId), created));
          refreshLists();
        } catch (error) {
          queryClient.setQueryData<ShoppingItem[]>(activeKey, (current) => withoutItem(current, tempId));
          setEditor(edited);
          Alert.alert("Couldn't add item", error instanceof Error ? error.message : "Please try again.");
          return;
        }
      } else {
        const optimistic = { ...edited, ...values, updatedAt: new Date().toISOString() };
        const saved = await mutateItem(edited, false, optimistic, () => api.updateItem(id, edited.id, values.name, values.category ?? "", values.quantity ?? ""), "Couldn't save item");
        if (!saved) { setEditor(edited); return; }
      }
    } finally { savingRef.current = false; setSaving(false); }
  };
  const toggleCompleted = async (item: ShoppingItem) => {
    void Haptics.selectionAsync();
    const complete = !item.completedAt;
    await mutateItem(item, false, { ...item, completedAt: complete ? new Date().toISOString() : null }, () => api.completeItem(id, item.id, complete), "Couldn't update item");
  };
  const addQuickItem = async () => {
    const value = quickName.trim();
    if (!value || quickPendingRef.current) return;
    void Haptics.selectionAsync();
    const tempId = `pending-${Date.now()}`;
    const date = new Date().toISOString();
    quickPendingRef.current = true; setQuickName(""); setQuickPending(true);
    try {
      await queryClient.cancelQueries({ queryKey: activeKey });
      scrollAfterQuickAdd.current = true;
      queryClient.setQueryData<ShoppingItem[]>(activeKey, (current) => withItem(current, { id: tempId, listId: id, name: value, category: null, quantity: null, completedAt: null, archivedAt: null, createdAt: date, updatedAt: date }));
      const item = await api.addItem(id, value, "", "");
      queryClient.setQueryData<ShoppingItem[]>(activeKey, (current) => withItem(withoutItem(current, tempId), item));
      refreshLists();
    } catch (error) {
      queryClient.setQueryData<ShoppingItem[]>(activeKey, (current) => withoutItem(current, tempId));
      setQuickName(value);
      Alert.alert("Couldn't add item", error instanceof Error ? error.message : "Please try again.");
    } finally { quickPendingRef.current = false; setQuickPending(false); }
  };
  const deleteList = async () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    await queryClient.cancelQueries({ queryKey: listsKey });
    const previous = queryClient.getQueryData<ShoppingList[]>(listsKey)?.find((entry) => entry.id === id);
    queryClient.setQueryData<ShoppingList[]>(listsKey, (current = []) => current.filter((entry) => entry.id !== id));
    router.back();
    try { await api.deleteList(id); }
    catch (error) {
      if (previous) queryClient.setQueryData<ShoppingList[]>(listsKey, (current = []) => [previous, ...current]);
      Alert.alert("Couldn't delete list", error instanceof Error ? error.message : "Please try again.");
    }
  };
  const confirmDeleteList = () => Alert.alert("Delete this list?", "All its items will be removed too.", [{ text: "Cancel" }, { text: "Delete", style: "destructive", onPress: () => void deleteList() }]);
  const confirmDeleteItem = (item: ShoppingItem) => Alert.alert("Remove item?", item.name, [{ text: "Cancel" }, { text: "Remove", style: "destructive", onPress: () => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); void mutateItem(item, null, null, () => api.deleteItem(id, item.id), "Couldn't remove item"); } }]);
  const clearArchived = async () => {
    if (clearingArchived.current) return;
    clearingArchived.current = true;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      await queryClient.cancelQueries({ queryKey: archivedKey });
      const previous = queryClient.getQueryData<ShoppingItem[]>(archivedKey) ?? [];
      queryClient.setQueryData<ShoppingItem[]>(archivedKey, []);
      try { await api.deleteArchivedItems(id); refreshLists(); }
      catch (error) {
        queryClient.setQueryData<ShoppingItem[]>(archivedKey, previous);
        Alert.alert("Couldn't remove archived items", error instanceof Error ? error.message : "Please try again.");
      }
    } finally { clearingArchived.current = false; }
  };
  const confirmClearArchived = () => Alert.alert("Remove all archived items?", `This permanently removes ${archivedQuery.data?.length ?? 0} items from this list.`, [{ text: "Cancel" }, { text: "Remove all", style: "destructive", onPress: () => void clearArchived() }]);
  const renameList = async () => {
    const nextName = listName.trim();
    if (!nextName) return;
    await queryClient.cancelQueries({ queryKey: listsKey });
    const previous = queryClient.getQueryData<ShoppingList[]>(listsKey)?.find((entry) => entry.id === id);
    queryClient.setQueryData<ShoppingList[]>(listsKey, (current = []) => current.map((entry) => entry.id === id ? { ...entry, name: nextName } : entry));
    setRename(false);
    try {
      const saved = await api.renameList(id, nextName);
      queryClient.setQueryData<ShoppingList[]>(listsKey, (current = []) => current.map((entry) => entry.id === id ? saved : entry));
    } catch (error) {
      if (previous) queryClient.setQueryData<ShoppingList[]>(listsKey, (current = []) => current.map((entry) => entry.id === id ? previous : entry));
      setRename(true);
      Alert.alert("Couldn't rename list", error instanceof Error ? error.message : "Please try again.");
    }
  };
  const archiveItem = async (item: ShoppingItem) => {
    void Haptics.selectionAsync();
    await mutateItem(item, true, { ...item, archivedAt: new Date().toISOString() }, () => api.archiveItem(id, item.id), "Couldn't archive item");
  };
  const restoreItem = async (item: ShoppingItem) => {
    void Haptics.selectionAsync();
    await mutateItem(item, false, { ...item, archivedAt: null }, () => api.restoreItem(id, item.id), "Couldn't restore item");
  };
  const archiveCompleted = async () => {
    if (archivingCompleted.current || pendingItems.current.size || clearingArchived.current) return;
    archivingCompleted.current = true;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      await queryClient.cancelQueries({ queryKey: ["items", id] });
      const previousActive = queryClient.getQueryData<ShoppingItem[]>(activeKey) ?? [];
      const previousArchived = queryClient.getQueryData<ShoppingItem[]>(archivedKey) ?? [];
      const date = new Date().toISOString();
      const moving = previousActive.filter((item) => !!item.completedAt);
      queryClient.setQueryData<ShoppingItem[]>(activeKey, previousActive.filter((item) => !item.completedAt));
      queryClient.setQueryData<ShoppingItem[]>(archivedKey, moving.reduce((current, item) => withItem(current, { ...item, archivedAt: date, updatedAt: date }), previousArchived));
      try { await api.archiveCompletedItems(id); refreshLists(); }
      catch (error) {
        queryClient.setQueryData(activeKey, previousActive);
        queryClient.setQueryData(archivedKey, previousArchived);
        Alert.alert("Couldn't archive completed items", error instanceof Error ? error.message : "Please try again.");
      }
    } finally { archivingCompleted.current = false; }
  };
  const showListOptions = () => {
    const doneCount = activeQuery.data?.filter((item) => !!item.completedAt).length ?? 0;
    const archiveOption = `Archive completed (${doneCount})`;
    const options = ["Cancel", "Archived items", ...(doneCount ? [archiveOption] : []), "People & sharing", ...(list?.role === "member" ? [] : ["Rename list", "Delete list"])];
    ActionSheetIOS.showActionSheetWithOptions({ options, cancelButtonIndex: 0, destructiveButtonIndex: options.indexOf("Delete list") >= 0 ? options.indexOf("Delete list") : undefined, title: list?.name }, (choice) => {
      const action = options[choice];
      if (action === "Archived items") router.push(`/list/${id}/archived`);
      if (action === archiveOption) void archiveCompleted();
      if (action === "People & sharing") router.push(`/list/${id}/sharing`);
      if (action === "Rename list") { setListName(list?.name ?? ""); setRename(true); }
      if (action === "Delete list") confirmDeleteList();
    });
  };
  const showItemOptions = (item: ShoppingItem) => {
    const options = archived ? ["Cancel", "Restore", "Remove"] : item.completedAt ? ["Cancel", "Edit", "Archive", "Remove"] : ["Cancel", "Edit", "Remove"];
    ActionSheetIOS.showActionSheetWithOptions({ options, cancelButtonIndex: 0, destructiveButtonIndex: options.length - 1, title: item.name }, (choice) => {
      const selected = options[choice];
      if (selected === "Edit") openEditor(item);
      if (selected === "Archive") void archiveItem(item);
      if (selected === "Restore") void restoreItem(item);
      if (selected === "Remove") confirmDeleteItem(item);
    });
  };
  return <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]} edges={["top"]}>
    <PageHeader title={archived ? "Archived" : list?.name ?? "Shopping list"} backLabel={archived ? "List" : "Lists"} actions={
      <View style={[styles.headerActions, { backgroundColor: colors.surface }]}>
        {!archived && <Pressable accessibilityRole="button" accessibilityLabel="Add item" onPressIn={() => void Haptics.selectionAsync()} onPress={() => openEditor("new")} style={({ pressed }) => [styles.headerPlus, { backgroundColor: pressed ? colors.accentSoft : "transparent", transform: [{ scale: pressed ? 0.88 : 1 }] }]}><SymbolView name="plus" size={20} weight="medium" tintColor={colors.accent} /></Pressable>}
        <Pressable accessibilityRole="button" accessibilityLabel={archived ? "Remove all archived items" : "List options"} disabled={archived && items.length === 0} onPressIn={() => void Haptics.selectionAsync()} onPress={archived ? confirmClearArchived : showListOptions} style={({ pressed }) => [styles.headerMore, { backgroundColor: pressed ? colors.accentSoft : "transparent", opacity: archived && items.length === 0 ? 0.35 : 1, transform: [{ scale: pressed ? 0.88 : 1 }] }]}><SymbolView name={archived ? "trash" : "ellipsis"} size={20} weight="semibold" tintColor={archived ? colors.destructive : colors.accent} /></Pressable>
      </View>
    } />
    <ScrollView ref={scrollRef} style={styles.screen} contentInsetAdjustmentBehavior="never" keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" refreshControl={<RefreshControl refreshing={manualRefreshing} onRefresh={() => void pullToRefresh()} tintColor={colors.accent} />} contentContainerStyle={styles.content} onContentSizeChange={() => { if (scrollAfterQuickAdd.current) { scrollAfterQuickAdd.current = false; scrollRef.current?.scrollToEnd({ animated: true }); } }}>
    <SyncBanner />
    <View style={[styles.summary, { backgroundColor: colors.accentSoft }]}>
      <View style={styles.summaryTop}><View><Text style={[styles.summaryLabel, { color: colors.accent }]}>{archived ? "YOUR HISTORY" : "SHOPPING PROGRESS"}</Text><Text style={[styles.summaryNumber, { color: colors.ink }]}>{archived ? `${items.length} archived` : items.length ? `${completed} of ${items.length} done` : "Ready when you are"}</Text></View><SymbolView name={archived ? "archivebox" : "basket"} size={27} tintColor={colors.accent} /></View>
      {!archived && <View style={[styles.track, { backgroundColor: colors.line }]}><View style={[styles.progress, { backgroundColor: colors.accent, width: `${items.length ? Math.round(completed / items.length * 100) : 0}%` }]} /></View>}
    </View>
    {isPending ? <Text style={[styles.message, { color: colors.secondary }]}>Loading items…</Text> : error && !currentQuery.data ? <View style={styles.empty}><Text style={[styles.emptyTitle, { color: colors.ink }]}>Couldn't load items</Text><Text style={[styles.emptyBody, { color: colors.secondary }]}>{error.message}</Text></View> : archived && groups.length === 0 ?
      <View style={styles.empty}><View style={[styles.emptyIcon, { backgroundColor: colors.accentSoft }]}><SymbolView name="archivebox" size={36} tintColor={colors.accent} /></View><Text style={[styles.emptyTitle, { color: colors.ink }]}>Nothing archived yet</Text><Text style={[styles.emptyBody, { color: colors.secondary }]}>Completed items you archive will appear here.</Text></View> : displayGroups.map((group) => <View key={group.title} style={styles.group}>
        <Text style={[styles.groupTitle, { color: colors.secondary }]}>{group.title.toUpperCase()}</Text>
        <View style={[styles.groupSurface, { backgroundColor: colors.surface }]}>{group.data.map((item, index) => <Swipeable key={item.id} enabled={!item.id.startsWith("pending-")} friction={1.5} leftThreshold={32} rightThreshold={40} overshootLeft={false} overshootRight={false} containerStyle={index > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line } : undefined}
          renderLeftActions={(_progress, _translation, methods) => <SwipeAction label={archived ? "Restore" : item.completedAt ? "Undo" : "Done"} symbol={archived ? "arrow.uturn.backward" : item.completedAt ? "arrow.uturn.backward" : "checkmark"} background={colors.accent} onPress={() => { methods.close(); if (archived) void restoreItem(item); else void toggleCompleted(item); }} />}
          renderRightActions={(_progress, _translation, methods) => <View style={styles.swipeActions}>
            {!archived && !!item.completedAt && <SwipeAction label="Archive" symbol="archivebox" background="#557B9D" onPress={() => { methods.close(); void archiveItem(item); }} />}
            <SwipeAction label="Remove" symbol="trash" background={colors.destructive} onPress={() => { methods.close(); confirmDeleteItem(item); }} />
          </View>}><View style={[styles.itemRow, { backgroundColor: colors.surface }]}>
          {!archived && <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: !!item.completedAt }} accessibilityLabel={`Mark ${item.name} ${item.completedAt ? "incomplete" : "complete"}`} hitSlop={8} disabled={item.id.startsWith("pending-")} onPress={() => void toggleCompleted(item)} style={styles.check}><SymbolView name={item.completedAt ? "checkmark.circle.fill" : "circle"} size={26} tintColor={item.completedAt ? colors.accent : colors.tertiary} /></Pressable>}
          {archived && <SymbolView name="archivebox" size={19} tintColor={colors.tertiary} style={styles.archivedIcon} />}
          <Pressable style={styles.itemText} disabled={item.id.startsWith("pending-")} onPress={() => archived ? showItemOptions(item) : openEditor(item)}><Text style={[styles.itemName, { color: item.completedAt ? colors.secondary : colors.ink }, !!item.completedAt && styles.completed]}>{item.name}</Text>{!!item.quantity && <Text style={[styles.itemDetail, { color: colors.secondary }]}>{item.quantity}</Text>}</Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={`Options for ${item.name}`} hitSlop={8} disabled={item.id.startsWith("pending-")} onPress={() => showItemOptions(item)} style={styles.more}><SymbolView name="ellipsis" size={20} tintColor={colors.secondary} /></Pressable>
        </View></Swipeable>)}
        {!archived && group.title === "Other items" && <View style={[styles.quickAdd, group.data.length > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line }]}>
          <View style={styles.quickIcon}><SymbolView name="plus.circle.fill" size={26} tintColor={colors.accent} /></View>
          <TextInput value={quickName} onChangeText={setQuickName} onFocus={() => requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: true }))} placeholder="Add an item" placeholderTextColor={colors.tertiary} returnKeyType="done" onSubmitEditing={() => void addQuickItem()} blurOnSubmit={false} editable={!quickPending} style={[styles.quickInput, { color: colors.ink }]} accessibilityLabel="Add an item" />
          {!!quickName.trim() && <Pressable accessibilityRole="button" accessibilityLabel="Add item" onPress={() => void addQuickItem()} style={({ pressed }) => [styles.quickSubmit, { backgroundColor: pressed ? colors.accentSoft : "transparent", transform: [{ scale: pressed ? 0.88 : 1 }] }]}><SymbolView name="arrow.up.circle.fill" size={28} tintColor={colors.accent} /></Pressable>}
        </View>}</View>
      </View>)}
    <FormSheet visible={!!editor} title={editor === "new" ? "Add item" : "Edit item"} action={editor === "new" ? "Add" : "Save"} canSave={!!name.trim() && !saving} saving={saving} onClose={() => setEditor(null)} onSave={() => void saveItem()}>
      <FormField label="ITEM" placeholder="Milk" value={name} onChangeText={setName} autoFocus maxLength={160} returnKeyType="next" />
      <FormField label="QUANTITY" placeholder="2 cartons" value={quantity} onChangeText={setQuantity} maxLength={40} />
      <FormField label="CATEGORY" placeholder="Dairy" value={category} onChangeText={setCategory} maxLength={80} />
      {!!usedCategories.length && <View style={styles.suggestions}><Text style={[styles.suggestionLabel, { color: colors.secondary }]}>YOUR CATEGORIES</Text><View style={styles.chips}>{usedCategories.map((value) => <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: category.toLocaleLowerCase() === value.toLocaleLowerCase() }} onPress={() => selectCategory(value)} style={[styles.chip, { backgroundColor: category.toLocaleLowerCase() === value.toLocaleLowerCase() ? colors.accent : colors.accentSoft }]}><Text style={[styles.chipText, { color: category.toLocaleLowerCase() === value.toLocaleLowerCase() ? colors.background : colors.accent }]}>{value}</Text></Pressable>)}</View></View>}
      {!!commonCategories.length && <View style={styles.suggestions}><Text style={[styles.suggestionLabel, { color: colors.secondary }]}>COMMON CATEGORIES</Text><View style={styles.chips}>{commonCategories.map((value) => <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: category.toLocaleLowerCase() === value.toLocaleLowerCase() }} onPress={() => selectCategory(value)} style={[styles.chip, { backgroundColor: category.toLocaleLowerCase() === value.toLocaleLowerCase() ? colors.accent : colors.accentSoft }]}><Text style={[styles.chipText, { color: category.toLocaleLowerCase() === value.toLocaleLowerCase() ? colors.background : colors.accent }]}>{value}</Text></Pressable>)}</View></View>}
    </FormSheet>
    <FormSheet visible={rename} title="Rename list" onClose={() => setRename(false)} onSave={() => void renameList()} canSave={!!listName.trim()}>
      <FormField label="LIST NAME" value={listName} onChangeText={setListName} autoFocus maxLength={100} />
    </FormSheet>
    </ScrollView>
  </SafeAreaView>;
}

function SwipeAction({ label, symbol, background, onPress }: { label: string; symbol: SymbolViewProps["name"]; background: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.swipeAction, { backgroundColor: background, opacity: pressed ? 0.75 : 1 }]}>
    <SymbolView name={symbol} size={21} tintColor="#FFFFFF" /><Text style={styles.swipeLabel}>{label}</Text>
  </Pressable>;
}

export default function ShoppingListScreen() { return <ShoppingListView />; }

const styles = StyleSheet.create({
  screen: { flex: 1 }, content: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 56 }, headerActions: { width: 96, height: 44, borderRadius: 16, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", overflow: "hidden" }, headerPlus: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 14 }, headerMore: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 14 },
  summary: { borderRadius: 20, padding: 18, gap: 16 }, summaryTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" }, summaryLabel: { fontSize: 11, fontWeight: "800", letterSpacing: 1.25, marginBottom: 7 }, summaryNumber: { fontSize: 22, fontWeight: "700", letterSpacing: -0.55 }, track: { height: 6, borderRadius: 3, overflow: "hidden" }, progress: { height: 6, borderRadius: 3 },
  group: { marginTop: 16 }, groupTitle: { fontSize: 12, fontWeight: "700", letterSpacing: 1.05, marginLeft: 5, marginBottom: 8 }, groupSurface: { borderRadius: 18, overflow: "hidden" }, itemRow: { minHeight: 64, flexDirection: "row", alignItems: "center", paddingHorizontal: 12, gap: 10 }, check: { width: 34, height: 48, justifyContent: "center", alignItems: "center" }, archivedIcon: { marginHorizontal: 7 }, itemText: { flex: 1, minHeight: 62, justifyContent: "center", paddingVertical: 8 }, itemName: { fontSize: 17, fontWeight: "500", letterSpacing: -0.2 }, itemDetail: { fontSize: 13, marginTop: 3 }, completed: { textDecorationLine: "line-through" }, more: { width: 33, height: 48, justifyContent: "center", alignItems: "center" },
  message: { fontSize: 15, textAlign: "center", marginTop: 75 }, empty: { alignItems: "center", paddingHorizontal: 25, paddingTop: 95, gap: 12 }, emptyIcon: { width: 76, height: 76, borderRadius: 23, alignItems: "center", justifyContent: "center", marginBottom: 10 }, emptyTitle: { fontSize: 21, fontWeight: "700", letterSpacing: -0.4, textAlign: "center" }, emptyBody: { fontSize: 15, lineHeight: 22, textAlign: "center" },
  suggestions: { gap: 11, marginTop: 6 }, suggestionLabel: { fontSize: 12, fontWeight: "700", letterSpacing: 1.05 }, chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 }, chip: { paddingHorizontal: 13, paddingVertical: 8, borderRadius: 20 }, chipText: { fontSize: 14, fontWeight: "600" },
  quickAdd: { minHeight: 64, flexDirection: "row", alignItems: "center", paddingHorizontal: 12, gap: 10 }, quickIcon: { width: 34, height: 48, alignItems: "center", justifyContent: "center" }, quickInput: { flex: 1, minHeight: 62, fontSize: 17, paddingVertical: 8 }, quickSubmit: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  swipeActions: { flexDirection: "row", height: "100%" }, swipeAction: { width: 80, height: "100%", alignItems: "center", justifyContent: "center", gap: 4 }, swipeLabel: { fontSize: 12, fontWeight: "700", color: "#FFFFFF" },
});
