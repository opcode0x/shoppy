import { useRef } from "react";
import { Alert } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { ShoppingItem } from "@shoppy/shared";
import { api } from "../../../lib/api";
import { OfflineQueueRecoveryError } from "../../../lib/offlineQueueStore";
import { listKeys } from "../model/queryKeys";

export type ItemValues = { name: string; category: string | null; description: string | null; quantity: string | null; productUrl: string | null };

function withItem(current: ShoppingItem[] = [], item: ShoppingItem) {
  if (current.some((entry) => entry.id === item.id)) return current.map((entry) => entry.id === item.id ? item : entry);
  return [...current, item].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

function withoutItem(current: ShoppingItem[] = [], itemId: string) {
  return current.filter((entry) => entry.id !== itemId);
}

export function useItemMutations(listId: string) {
  const queryClient = useQueryClient();
  const { t } = useTranslation();
  const pendingItems = useRef(new Set<string>());
  const clearingArchived = useRef(false);
  const archivingCompleted = useRef(false);
  const activeKey = listKeys.items(listId, false);
  const archivedKey = listKeys.items(listId, true);
  const refreshLists = () => { void queryClient.invalidateQueries({ queryKey: listKeys.all }); };
  const reportError = (title: string, error: unknown) => Alert.alert(title, error instanceof OfflineQueueRecoveryError ? t("sync.recoveryError") : error instanceof Error ? error.message : t("common.retry"));

  const mutate = async (item: ShoppingItem, targetArchived: boolean | null, optimistic: ShoppingItem | null, send: () => Promise<ShoppingItem | void>, errorTitle: string) => {
    if (pendingItems.current.has(item.id) || clearingArchived.current) return false;
    pendingItems.current.add(item.id);
    const sourceArchived = !!item.archivedAt;
    const sourceKey = sourceArchived ? archivedKey : activeKey;
    const targetKey = targetArchived === null ? null : targetArchived ? archivedKey : activeKey;
    try {
      await queryClient.cancelQueries({ queryKey: listKeys.allItems(listId) });
      if (targetArchived === sourceArchived && optimistic) queryClient.setQueryData<ShoppingItem[]>(sourceKey, (current) => withItem(current, optimistic));
      else {
        queryClient.setQueryData<ShoppingItem[]>(sourceKey, (current) => withoutItem(current, item.id));
        if (targetKey && optimistic) queryClient.setQueryData<ShoppingItem[]>(targetKey, (current) => withItem(current, optimistic));
      }
      const result = await send();
      if (result && targetKey) queryClient.setQueryData<ShoppingItem[]>(targetKey, (current) => withItem(current, result));
      refreshLists();
      return true;
    } catch (error) {
      if (targetKey && targetArchived !== sourceArchived) queryClient.setQueryData<ShoppingItem[]>(targetKey, (current) => withoutItem(current, item.id));
      queryClient.setQueryData<ShoppingItem[]>(sourceKey, (current) => withItem(current, item));
      reportError(errorTitle, error);
      return false;
    } finally { pendingItems.current.delete(item.id); }
  };

  const create = async (values: ItemValues) => {
    const date = new Date().toISOString();
    const tempId = `pending-${Date.now()}`;
    await queryClient.cancelQueries({ queryKey: activeKey });
    queryClient.setQueryData<ShoppingItem[]>(activeKey, (current) => withItem(current, { id: tempId, listId, ...values, completedAt: null, archivedAt: null, createdAt: date, updatedAt: date }));
    try {
      const created = await api.addItem(listId, values);
      queryClient.setQueryData<ShoppingItem[]>(activeKey, (current) => withItem(withoutItem(current, tempId), created));
      refreshLists();
      return true;
    } catch (error) {
      queryClient.setQueryData<ShoppingItem[]>(activeKey, (current) => withoutItem(current, tempId));
      reportError(t("list.addError"), error);
      return false;
    }
  };

  const update = (item: ShoppingItem, values: ItemValues) => mutate(item, false, { ...item, ...values, updatedAt: new Date().toISOString() }, () => api.updateItem(listId, item.id, values), t("list.saveError"));
  const toggleComplete = (item: ShoppingItem) => {
    const completed = !item.completedAt;
    return mutate(item, false, { ...item, completedAt: completed ? new Date().toISOString() : null }, () => api.completeItem(listId, item.id, completed), t("list.updateItemError"));
  };
  const remove = (item: ShoppingItem) => mutate(item, null, null, () => api.deleteItem(listId, item.id), t("list.removeError"));
  const archive = (item: ShoppingItem) => mutate(item, true, { ...item, archivedAt: new Date().toISOString() }, () => api.archiveItem(listId, item.id), t("list.archiveError"));
  const restore = (item: ShoppingItem) => mutate(item, false, { ...item, archivedAt: null }, () => api.restoreItem(listId, item.id), t("list.restoreError"));

  const clearArchived = async () => {
    if (clearingArchived.current) return false;
    clearingArchived.current = true;
    try {
      await queryClient.cancelQueries({ queryKey: archivedKey });
      const previous = queryClient.getQueryData<ShoppingItem[]>(archivedKey) ?? [];
      queryClient.setQueryData<ShoppingItem[]>(archivedKey, []);
      try { await api.deleteArchivedItems(listId); refreshLists(); return true; }
      catch (error) { queryClient.setQueryData<ShoppingItem[]>(archivedKey, previous); reportError(t("list.clearArchivedError"), error); return false; }
    } finally { clearingArchived.current = false; }
  };

  const archiveCompleted = async () => {
    if (archivingCompleted.current || pendingItems.current.size || clearingArchived.current) return false;
    archivingCompleted.current = true;
    try {
      await queryClient.cancelQueries({ queryKey: listKeys.allItems(listId) });
      const previousActive = queryClient.getQueryData<ShoppingItem[]>(activeKey) ?? [];
      const previousArchived = queryClient.getQueryData<ShoppingItem[]>(archivedKey) ?? [];
      const date = new Date().toISOString();
      const moving = previousActive.filter((item) => !!item.completedAt);
      queryClient.setQueryData<ShoppingItem[]>(activeKey, previousActive.filter((item) => !item.completedAt));
      queryClient.setQueryData<ShoppingItem[]>(archivedKey, moving.reduce((current, item) => withItem(current, { ...item, archivedAt: date, updatedAt: date }), previousArchived));
      try { await api.archiveCompletedItems(listId); refreshLists(); return true; }
      catch (error) { queryClient.setQueryData(activeKey, previousActive); queryClient.setQueryData(archivedKey, previousArchived); reportError(t("list.archiveCompletedError"), error); return false; }
    } finally { archivingCompleted.current = false; }
  };

  return { activeKey, create, update, toggleComplete, remove, archive, restore, clearArchived, archiveCompleted };
}
