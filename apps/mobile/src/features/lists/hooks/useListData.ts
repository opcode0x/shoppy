import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { COMMON_SHOPPING_CATEGORIES, type ShoppingItem, type ShoppingList } from "@shoppy/shared";
import { api } from "../../../lib/api";
import { listKeys } from "../model/queryKeys";

export type ItemGroup = { title: string; data: ShoppingItem[] };

function groupItems(items: ShoppingItem[]): ItemGroup[] {
  const byCategory = new Map<string, ShoppingItem[]>();
  for (const item of items) {
    const key = item.category?.trim() || "Other items";
    byCategory.set(key, [...(byCategory.get(key) ?? []), item]);
  }
  return [...byCategory.entries()]
    .sort(([a], [b]) => a === "Other items" ? 1 : b === "Other items" ? -1 : a.localeCompare(b))
    .map(([title, data]) => ({ title, data }));
}

export function useListData(listId: string, archived: boolean) {
  const listsQuery = useQuery({ queryKey: listKeys.all, queryFn: api.lists });
  const activeQuery = useQuery({ queryKey: listKeys.items(listId, false), queryFn: () => api.items(listId, false), enabled: !!listId, refetchInterval: 60_000 });
  const archivedQuery = useQuery({ queryKey: listKeys.items(listId, true), queryFn: () => api.items(listId, true), enabled: !!listId, refetchInterval: 60_000 });
  const currentQuery = archived ? archivedQuery : activeQuery;
  const items = currentQuery.data ?? [];
  const groups = useMemo(() => groupItems(items), [items]);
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
  const list = (listsQuery.data as ShoppingList[] | undefined)?.find((entry) => entry.id === listId);
  return { list, activeQuery, archivedQuery, currentQuery, items, groups, displayGroups, usedCategories, commonCategories };
}
