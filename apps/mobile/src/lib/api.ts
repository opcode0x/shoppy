import { createAuthClient } from "better-auth/react";
import { expoClient } from "@better-auth/expo/client";
import { apiKeyClient } from "@better-auth/api-key/client";
import * as SecureStore from "expo-secure-store";
import * as Network from "expo-network";
import { confirmedMutationRejection, mutateWithQueue, sendWhenReachable } from "./queuedMutation";
import type { ListInvitation, ListSharing, ShoppingItem, ShoppingList, ShoppingListIcon } from "@shoppy/shared";
import type { ItemValues } from "../features/lists/hooks/useItemMutations";
import { getActiveQueue, setActiveQueue, type QueuedChange } from "./offlineQueueStore";
import { recordAppEvent } from "./analytics";
import { AuthenticationRequiredError, getActiveSession, isConfirmedAuthenticationError } from "./mobileSessionState";
import { getQueueOwner } from "./queueAccess";
import { isNetworkError, isNotFoundError, resetTrpcClient, trpc, type RequestOwner } from "../shared/api/trpc";

const localExpoHost = (host: string) => {
  const parts = host.split(".").map(Number);
  if (host === "localhost") return true;
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  return parts[0] === 10 || parts[0] === 127 || (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31)
    || (parts[0] === 192 && parts[1] === 168) || (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127);
};
// The client stays idle until the user selects a server. This reserved URL only initializes Better Auth.
export const defaultBaseURL = "https://server.invalid";
export const serverStorageKey = "shoppy_server_url";
export function normalizeServerURL(input: string): string {
  const value = input.trim();
  const url = new URL(value.includes("://") ? value : `https://${value}`);
  if (!(["http:", "https:"].includes(url.protocol)) || !url.hostname || url.username || url.password || url.search || url.hash || (url.pathname !== "/" && url.pathname !== "")) {
    throw new Error("Enter a server address such as https://shoppy.example.com or http://192.168.1.10:3333.");
  }
  if (url.protocol === "http:" && !localExpoHost(url.hostname) && !url.hostname.endsWith(".local")) {
    throw new Error("Use HTTPS for servers outside your local network or Tailscale.");
  }
  return url.origin;
}
export const storagePrefix = (url: string) => url === defaultBaseURL ? "shoppy" : `shoppy_${Array.from(url).map((character) => character.charCodeAt(0).toString(16).padStart(2, "0")).join("")}`;
export function createServerClient(baseURL: string) {
  return createAuthClient({
    baseURL,
    fetchOptions: { timeout: 15_000, headers: { "x-shoppy-client": "mobile" } },
    plugins: [expoClient({ scheme: "shoppy", storagePrefix: storagePrefix(baseURL), storage: SecureStore }), apiKeyClient()],
  });
}
export type ServerClient = ReturnType<typeof createServerClient>;
export let baseURL = defaultBaseURL;
export let authClient: ServerClient = createServerClient(defaultBaseURL);
export function selectServer(url: string) {
  getActiveSession()?.dispose();
  setActiveQueue(null);
  baseURL = url;
  authClient = createServerClient(url);
  resetTrpcClient();
}
const clientId = () => `client-${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
const cachedItem = (listId: string, itemId: string) => {
  const cache = getActiveQueue()?.queryClient;
  return ([false, true] as const).flatMap((archived) => cache?.getQueryData<ShoppingItem[]>(["items", listId, archived]) ?? []).find((item) => item.id === itemId);
};
async function queuedMutation<T>(change: QueuedChange, fallback: () => T, event?: string): Promise<T> {
  const queue = getActiveQueue();
  const owner = queue ? getQueueOwner(queue) : undefined;
  if (owner && (getActiveSession() !== owner.access || !owner.access.matchesIdentity(owner.userId))) throw new AuthenticationRequiredError();
  const localResult = fallback(); // Capture this account's cache before any asynchronous transition.
  const result = await mutateWithQueue(queue, change, () => sendQueuedOperation(change, owner) as Promise<T>, () => localResult);
  if (event) recordAppEvent(event);
  return result;
}
export async function sendQueuedOperation(change: QueuedChange, owner?: RequestOwner) {
  const access = owner?.access ?? getActiveSession();
  const userId = owner?.userId ?? access?.getSnapshot().identity?.id;
  if (!access || !userId) throw new AuthenticationRequiredError();
  const binding = { access, userId }; // Capture ownership before asynchronous connectivity lookup.
  return sendWhenReachable(Network.getNetworkStateAsync, async () => {
    try {
      const client = trpc(binding);
      switch (change.procedure) {
        case "addItem": return await client.addItem.mutate(change.input as any);
        case "updateItem": return await client.updateItem.mutate(change.input as any);
        case "deleteItem": return await client.deleteItem.mutate(change.input as any);
        case "deleteArchived": return await client.deleteArchived.mutate(change.input as any);
        case "archiveItem": return await client.archiveItem.mutate(change.input as any);
        case "archiveCompleted": return await client.archiveCompleted.mutate(change.input as any);
        case "restoreItem": return await client.restoreItem.mutate(change.input as any);
      }
    }
    catch (error) {
      if (isConfirmedAuthenticationError(error)) throw new AuthenticationRequiredError();
      if (change.procedure === "deleteItem" && isNotFoundError(error)) return;
      if (isNetworkError(error)) throw Object.assign(error instanceof Error ? error : new Error("Server unavailable"), { networkFailure: true });
      const status = (error as { data?: { httpStatus?: number } })?.data?.httpStatus;
      if (confirmedMutationRejection(change.procedure, status)) {
        throw Object.assign(error instanceof Error ? error : new Error("Change rejected"), { definitelyNotSent: true });
      }
      throw error;
    }
  });
}
const itemChange = (change: Omit<QueuedChange, "id">): QueuedChange => ({ id: clientId(), ...change });
export const api = {
  lists: () => trpc().lists.query() as Promise<ShoppingList[]>,
  createList: async (name: string, icon: ShoppingListIcon) => { const list = await trpc().createList.mutate({ name, icon }); recordAppEvent("list_created"); return list; },
  renameList: (listId: string, name: string) => trpc().updateList.mutate({ listId, input: { name } }),
  updateList: (listId: string, updates: { name?: string; icon?: ShoppingListIcon | null }) => trpc().updateList.mutate({ listId, input: updates }),
  deleteList: (listId: string) => trpc().deleteList.mutate({ listId }),
  invitations: () => trpc().invitations.query() as Promise<ListInvitation[]>,
  acceptInvitation: async (invitationId: string) => { const list = await trpc().acceptInvitation.mutate({ invitationId }); recordAppEvent("invitation_accepted"); return list; },
  declineInvitation: (invitationId: string) => trpc().declineInvitation.mutate({ invitationId }),
  sharing: (listId: string) => trpc().sharing.query({ listId }) as Promise<ListSharing>,
  createShareLink: (listId: string) => trpc().createShareLink.mutate({ listId }),
  revokeShareLink: (listId: string) => trpc().revokeShareLink.mutate({ listId }),
  shareLinkInvitation: (token: string) => trpc().shareLinkInvitation.query({ token }),
  acceptShareLink: (token: string) => trpc().acceptShareLink.mutate({ token }),
  inviteToList: async (listId: string, email: string) => { const invitation = await trpc().invite.mutate({ listId, input: { email } }); recordAppEvent("collaborator_invited"); return invitation; },
  revokeInvitation: (listId: string, invitationId: string) => trpc().revokeInvitation.mutate({ listId, invitationId }),
  removeMember: (listId: string, memberId: string) => trpc().removeMember.mutate({ listId, memberId }),
  leaveList: (listId: string) => trpc().leaveList.mutate({ listId }),
  items: (listId: string, archived = false) => {
    const queue = getActiveQueue();
    const cached = queue?.hasPendingForList(listId) ? queue.queryClient.getQueryData<ShoppingItem[]>(["items", listId, archived]) : undefined;
    return cached ? Promise.resolve(cached) : trpc().items.query({ listId, archived }) as Promise<ShoppingItem[]>;
  },
  addItem: (listId: string, values: ItemValues) => {
    const id = clientId();
    const createdAt = new Date().toISOString();
    const item: ShoppingItem = { id, listId, ...values, completedAt: null, archivedAt: null, createdAt, updatedAt: createdAt };
    return queuedMutation(itemChange({ procedure: "addItem", listId, input: { listId, input: { ...values, clientId: id } } }), () => item, "item_added");
  },
  completeItem: (listId: string, itemId: string, completed: boolean) => queuedMutation(itemChange({ procedure: "updateItem", listId, input: { listId, itemId, input: { completed } } }), () => cachedItem(listId, itemId)!, completed ? "item_completed" : "item_uncompleted"),
  updateItem: (listId: string, itemId: string, values: ItemValues) => queuedMutation(itemChange({ procedure: "updateItem", listId, input: { listId, itemId, input: values } }), () => cachedItem(listId, itemId)!, "item_edited"),
  deleteItem: (listId: string, itemId: string) => queuedMutation(itemChange({ procedure: "deleteItem", listId, input: { listId, itemId } }), () => undefined, "item_deleted"),
  deleteArchivedItems: (listId: string) => queuedMutation(itemChange({ procedure: "deleteArchived", listId, input: { listId } }), () => ({ deleted: 0 }), "archived_items_cleared"),
  archiveItem: (listId: string, itemId: string) => queuedMutation(itemChange({ procedure: "archiveItem", listId, input: { listId, itemId } }), () => cachedItem(listId, itemId)!, "item_archived"),
  archiveCompletedItems: (listId: string) => queuedMutation(itemChange({ procedure: "archiveCompleted", listId, input: { listId } }), () => ({ archived: 0 }), "completed_items_archived"),
  restoreItem: (listId: string, itemId: string) => queuedMutation(itemChange({ procedure: "restoreItem", listId, input: { listId, itemId } }), () => cachedItem(listId, itemId)!, "item_restored"),
};
