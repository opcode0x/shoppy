import { useRef } from "react";
import { Alert } from "react-native";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { ListInvitation, ShoppingList, ShoppingListIcon } from "@shoppy/shared";
import { api } from "../../../lib/api";
import { listKeys } from "../model/queryKeys";

export function useListCollection() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const listsQuery = useQuery({ queryKey: listKeys.all, queryFn: api.lists, refetchInterval: 60_000 });
  const invitationsQuery = useQuery({ queryKey: listKeys.invitations, queryFn: api.invitations, refetchInterval: 60_000 });
  const pendingInvitations = useRef(new Set<string>());
  const message = (error: unknown) => error instanceof Error ? error.message : t("common.retry");

  const acceptInvitation = async (invitation: ListInvitation) => {
    if (pendingInvitations.current.has(invitation.id)) return;
    pendingInvitations.current.add(invitation.id);
    await queryClient.cancelQueries({ queryKey: listKeys.invitations });
    queryClient.setQueryData<ListInvitation[]>(listKeys.invitations, (current = []) => current.filter((entry) => entry.id !== invitation.id));
    void Haptics.selectionAsync();
    try {
      const list = await api.acceptInvitation(invitation.id);
      queryClient.setQueryData<ShoppingList[]>(listKeys.all, (current = []) => current.some((entry) => entry.id === list.id) ? current : [list, ...current]);
      void queryClient.invalidateQueries({ queryKey: listKeys.all });
      router.push(`/list/${list.id}`);
    } catch (error) {
      queryClient.setQueryData<ListInvitation[]>(listKeys.invitations, (current = []) => [invitation, ...current]);
      Alert.alert(t("lists.joinError"), message(error));
    } finally { pendingInvitations.current.delete(invitation.id); void queryClient.invalidateQueries({ queryKey: listKeys.invitations }); }
  };

  const declineInvitation = async (invitation: ListInvitation) => {
    if (pendingInvitations.current.has(invitation.id)) return;
    pendingInvitations.current.add(invitation.id);
    await queryClient.cancelQueries({ queryKey: listKeys.invitations });
    queryClient.setQueryData<ListInvitation[]>(listKeys.invitations, (current = []) => current.filter((entry) => entry.id !== invitation.id));
    void Haptics.selectionAsync();
    try { await api.declineInvitation(invitation.id); }
    catch (error) { queryClient.setQueryData<ListInvitation[]>(listKeys.invitations, (current = []) => [invitation, ...current]); Alert.alert(t("lists.declineError"), message(error)); }
    finally { pendingInvitations.current.delete(invitation.id); void queryClient.invalidateQueries({ queryKey: listKeys.invitations }); }
  };

  const create = useMutation({
    mutationFn: ({ name, icon }: { name: string; icon: ShoppingListIcon }) => api.createList(name, icon),
    onMutate: async ({ name, icon }) => {
      await queryClient.cancelQueries({ queryKey: listKeys.all });
      const id = `pending-${Date.now()}`;
      const date = new Date().toISOString();
      queryClient.setQueryData<ShoppingList[]>(listKeys.all, (current = []) => [{ id, ownerId: "", role: "owner", name, icon, createdAt: date, updatedAt: date }, ...current]);
      return { id };
    },
    onSuccess: (list, _input, context) => {
      queryClient.setQueryData<ShoppingList[]>(listKeys.all, (current = []) => current.map((entry) => entry.id === context.id ? list : entry));
      router.push(`/list/${list.id}`);
    },
    onError: (error, _input, context) => {
      queryClient.setQueryData<ShoppingList[]>(listKeys.all, (current = []) => current.filter((entry) => entry.id !== context?.id));
      Alert.alert(t("lists.createError"), message(error));
    },
  });

  const refresh = () => Promise.all([listsQuery.refetch(), invitationsQuery.refetch()]);
  return { listsQuery, invitationsQuery, acceptInvitation, declineInvitation, create, refresh };
}
