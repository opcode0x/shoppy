import { useState } from "react";
import { ActionSheetIOS, Alert } from "react-native";
import * as Haptics from "expo-haptics";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { ServerClient } from "../../../lib/api";

export type ManagedKey = { id: string; name: string | null; start: string | null; expiresAt: Date | string | null; lastRequest: Date | string | null };
type KeyList = ManagedKey[];
export const tokenDurations = [
  { seconds: 60 * 60 * 24 * 30 },
  { seconds: 60 * 60 * 24 * 90 },
  { seconds: 60 * 60 * 24 * 365 },
] as const;

export function useApiKeys(client: ServerClient, userId: string | undefined) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const keyQuery = ["account-api-keys", userId] as const;
  const [createVisible, setCreateVisible] = useState(false);
  const [keyName, setKeyName] = useState("");
  const [duration, setDuration] = useState<number>(tokenDurations[1].seconds);
  const [creating, setCreating] = useState(false);
  const [createdKey, setCreatedKey] = useState<{ name: string; value: string } | null>(null);
  const [renaming, setRenaming] = useState<ManagedKey | null>(null);
  const [renamedName, setRenamedName] = useState("");
  const [savingName, setSavingName] = useState(false);
  const errorMessage = (error: unknown) => error instanceof Error ? error.message : t("common.retry");
  const query = useQuery({
    queryKey: keyQuery,
    enabled: !!userId,
    queryFn: async () => {
      const all: KeyList = [];
      let offset = 0;
      while (true) {
        const result = await client.apiKey.list({ query: { limit: 100, offset, sortBy: "createdAt", sortDirection: "desc" } });
        if (result.error || !result.data) throw new Error(result.error?.message ?? t("account.loadTokensError"));
        all.push(...result.data.apiKeys as ManagedKey[]);
        offset += result.data.apiKeys.length;
        if (offset >= result.data.total || result.data.apiKeys.length === 0) return all;
      }
    },
  });
  const beginCreate = () => { setKeyName(""); setDuration(tokenDurations[1].seconds); setCreateVisible(true); void Haptics.selectionAsync(); };
  const createKey = async () => {
    const name = keyName.trim();
    if (!name || creating) return;
    setCreating(true);
    try {
      const result = await client.apiKey.create({ name, expiresIn: duration });
      if (result.error || !result.data?.key) throw new Error(result.error?.message ?? t("account.createTokenError"));
      setCreateVisible(false);
      setCreatedKey({ name, value: result.data.key });
      void queryClient.invalidateQueries({ queryKey: keyQuery });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) { Alert.alert(t("account.createTokenError"), errorMessage(error)); }
    finally { setCreating(false); }
  };
  const revokeKey = async (key: ManagedKey) => {
    const previous = queryClient.getQueryData<KeyList>(keyQuery);
    queryClient.setQueryData<KeyList>(keyQuery, (current = []) => current.filter((entry) => entry.id !== key.id));
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      const result = await client.apiKey.delete({ keyId: key.id });
      if (result.error || !result.data?.success) throw new Error(result.error?.message ?? t("account.revokeError"));
      void queryClient.invalidateQueries({ queryKey: keyQuery });
    } catch (error) { queryClient.setQueryData(keyQuery, previous); Alert.alert(t("account.revokeError"), errorMessage(error)); }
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
      const result = await client.apiKey.update({ keyId: key.id, name });
      if (result.error || !result.data) throw new Error(result.error?.message ?? t("account.renameError"));
      void queryClient.invalidateQueries({ queryKey: keyQuery });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) { queryClient.setQueryData(keyQuery, previous); setRenaming(key); Alert.alert(t("account.renameError"), errorMessage(error)); }
    finally { setSavingName(false); }
  };
  const showKeyActions = (key: ManagedKey) => {
    void Haptics.selectionAsync();
    ActionSheetIOS.showActionSheetWithOptions({ options: [t("common.cancel"), t("account.rename"), t("account.revokeAction")], cancelButtonIndex: 0, destructiveButtonIndex: 2, title: key.name ?? t("account.apiToken") }, (choice) => {
      if (choice === 1) { setRenamedName(key.name ?? ""); setRenaming(key); }
      if (choice === 2) Alert.alert(t("account.revokeTitle"), t("account.revokeHint", { name: key.name ?? t("account.apiToken") }), [{ text: t("common.cancel") }, { text: t("account.revoke"), style: "destructive", onPress: () => void revokeKey(key) }]);
    });
  };
  return { ...query, createVisible, setCreateVisible, keyName, setKeyName, duration, setDuration, creating, createdKey, setCreatedKey, renaming, setRenaming, renamedName, setRenamedName, savingName, beginCreate, createKey, saveName, showKeyActions };
}
