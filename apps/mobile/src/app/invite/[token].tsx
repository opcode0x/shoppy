import { useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Redirect, router, useLocalSearchParams } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { ShoppingList } from "@shoppy/shared";
import { api, normalizeServerURL } from "../../lib/api";
import { useMobileSession } from "../../lib/MobileSessionProvider";
import { useServer } from "../../lib/ServerProvider";
import { usePalette } from "../../shared/design-system/theme";

export default function InviteLinkScreen() {
  const { token, server } = useLocalSearchParams<{ token: string; server: string }>();
  const { url, hasServer, changeServer } = useServer();
  const { identity, authenticated } = useMobileSession();
  const session = identity && authenticated ? { user: identity } : null;
  const queryClient = useQueryClient();
  const { t } = useTranslation();
  const colors = usePalette();
  const [pending, setPending] = useState(false);
  let invitedServer: string | null = null;
  try { if (typeof server === "string") invitedServer = normalizeServerURL(server); } catch { /* Invalid links stay on this screen. */ }
  const validToken = typeof token === "string" && /^[0-9a-f]{64}$/.test(token);
  const sameServer = !!invitedServer && hasServer && invitedServer === url;
  const invitation = useQuery({
    queryKey: ["share-link-invitation", url, token],
    queryFn: () => api.shareLinkInvitation(token!),
    enabled: validToken && sameServer && !!session?.user.id,
    retry: false,
  });
  const switchServer = async () => {
    if (!invitedServer || pending) return;
    setPending(true);
    try {
      await changeServer(invitedServer);
      router.replace({ pathname: "/invite/[token]", params: { token: token!, server: invitedServer } });
    }
    catch (error) { Alert.alert(t("signin.serverUnavailable"), error instanceof Error ? error.message : t("common.retry")); }
    finally { setPending(false); }
  };
  const accept = async () => {
    if (!validToken || pending) return;
    setPending(true);
    try {
      const list = await api.acceptShareLink(token);
      queryClient.setQueryData<ShoppingList[]>(["lists"], (current = []) => current.some((item) => item.id === list.id) ? current : [list, ...current]);
      void queryClient.invalidateQueries({ queryKey: ["lists"] });
      router.replace(`/list/${list.id}`);
    } catch (error) { Alert.alert(t("lists.joinError"), error instanceof Error ? error.message : t("common.retry")); }
    finally { setPending(false); }
  };
  const message = !validToken || !invitedServer ? t("sharing.invalidLink")
    : !sameServer ? t("sharing.linkServer", { server: invitedServer })
      : !session?.user.id ? t("sharing.signInToJoin")
        : invitation.isPending ? t("common.loading")
          : invitation.error ? t("sharing.invalidLink")
            : invitation.data?.alreadyJoined ? t("sharing.alreadyJoined")
              : t("sharing.joinHint", { name: invitation.data?.invitedByName });
  const action = validToken && invitedServer && (!sameServer ? { label: t("sharing.useInviteServer"), run: switchServer }
    : !session?.user.id ? { label: t("signin.signIn"), run: () => router.push({ pathname: "/sign-in", params: { returnTo: `/invite/${token}?server=${encodeURIComponent(invitedServer)}` } }) }
      : invitation.data ? { label: invitation.data.alreadyJoined ? t("lists.open") : t("lists.join"), run: invitation.data.alreadyJoined ? () => router.replace(`/list/${invitation.data!.listId}`) : accept }
        : invitation.error ? { label: t("common.retry"), run: () => void invitation.refetch() } : null);

  if (token === undefined) return <Redirect href={session?.user.id ? "/" : "/sign-in"} />;

  return <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]}><View style={styles.content}>
    <Text style={[styles.eyebrow, { color: colors.accent }]}>{t("lists.brand")}</Text>
    <Text style={[styles.title, { color: colors.ink }]}>{invitation.data?.listName ?? t("sharing.inviteLinkTitle")}</Text>
    <Text style={[styles.message, { color: colors.secondary }]}>{message}</Text>
    {action && <Pressable accessibilityRole="button" disabled={pending} onPress={action.run} style={({ pressed }) => [styles.button, { backgroundColor: colors.accent, opacity: pressed || pending ? 0.65 : 1 }]}><Text style={[styles.buttonText, { color: colors.background }]}>{pending ? t("common.pleaseWait") : action.label}</Text></Pressable>}
    <Pressable accessibilityRole="button" onPress={() => router.replace("/")} style={styles.cancel}><Text style={{ color: colors.secondary }}>{t("common.cancel")}</Text></Pressable>
  </View></SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 }, content: { flex: 1, justifyContent: "center", padding: 28, gap: 20 },
  eyebrow: { fontSize: 13, fontWeight: "800", letterSpacing: 2 }, title: { fontSize: 32, fontWeight: "700" },
  message: { fontSize: 16, lineHeight: 24 }, button: { minHeight: 54, borderRadius: 15, alignItems: "center", justifyContent: "center", marginTop: 10 },
  buttonText: { fontSize: 16, fontWeight: "700" }, cancel: { alignItems: "center", padding: 14 },
});
