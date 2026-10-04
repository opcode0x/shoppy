import { createAuthClient } from "better-auth/react";
import { expoClient } from "@better-auth/expo/client";
import { apiKeyClient } from "@better-auth/api-key/client";
import * as SecureStore from "expo-secure-store";
import type { ListInvitation, ListSharing, ShoppingItem, ShoppingList } from "@shoppy/shared";
import { getActiveQueue, type QueuedChange } from "./offlineQueueStore";
import { recordAppEvent } from "./analytics";

const localExpoHost = (host: string) => {
  const parts = host.split(".").map(Number);
  if (host === "localhost") return true;
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  return parts[0] === 10 || parts[0] === 127 || (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31)
    || (parts[0] === 192 && parts[1] === 168) || (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127);
};
// The client stays idle until the user selects a server. This URL only initializes Better Auth.
export const defaultBaseURL = "http://localhost:3000";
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
const storagePrefix = (url: string) => url === defaultBaseURL ? "shoppy" : `shoppy_${Array.from(url).map((character) => character.charCodeAt(0).toString(16).padStart(2, "0")).join("")}`;
export function createServerClient(baseURL: string) {
  return createAuthClient({
    baseURL,
    plugins: [expoClient({ scheme: "shoppy", storagePrefix: storagePrefix(baseURL), storage: SecureStore }), apiKeyClient()],
  });
}
export type ServerClient = ReturnType<typeof createServerClient>;
export let baseURL = defaultBaseURL;
export let authClient: ServerClient = createServerClient(defaultBaseURL);
export function selectServer(url: string) {
  baseURL = url;
  authClient = createServerClient(url);
}

class ApiRequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const cookie = await authClient.getCookie();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);
  let response: Response;
  try {
    response = await fetch(`${baseURL}${path}`, {
      ...init,
      signal: controller.signal,
      credentials: "omit",
      headers: { "Content-Type": "application/json", Cookie: cookie ?? "", ...init.headers },
    });
  } catch {
    throw Object.assign(new Error("Server unavailable. Your shopping change will sync when the connection returns."), { networkFailure: true });
  } finally { clearTimeout(timeout); }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new ApiRequestError(body.error ?? `Request failed (${response.status})`, response.status);
  }
  return response.status === 204 ? undefined as T : response.json();
}

const json = (body: unknown) => JSON.stringify(body);
const clientId = () => `client-${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
const cachedItem = (listId: string, itemId: string) => {
  const cache = getActiveQueue()?.queryClient;
  return ([false, true] as const).flatMap((archived) => cache?.getQueryData<ShoppingItem[]>(["items", listId, archived]) ?? []).find((item) => item.id === itemId);
};
async function queuedMutation<T>(change: QueuedChange, fallback: () => T, event?: string): Promise<T> {
  const queue = getActiveQueue();
  if (queue?.hasPending()) {
    await queue.enqueue(change);
    if (event) recordAppEvent(event);
    return fallback();
  }
  try {
    const result = await request<T>(change.path, { method: change.method, body: change.body });
    if (event) recordAppEvent(event);
    return result;
  }
  catch (error) {
    if (!(error as { networkFailure?: boolean })?.networkFailure || !queue) throw error;
    await queue.enqueue(change);
    if (event) recordAppEvent(event);
    return fallback();
  }
}
export async function sendQueuedOperation(change: QueuedChange) {
  try { await request(change.path, { method: change.method, body: change.body }); }
  catch (error) {
    if (change.method === "DELETE" && error instanceof ApiRequestError && error.status === 404) return;
    throw error;
  }
}
const itemChange = (listId: string, itemId: string, method: string, suffix = "", body?: unknown): QueuedChange => ({ id: clientId(), method, path: `/api/lists/${listId}/items${itemId ? `/${itemId}` : ""}${suffix}`, body: body === undefined ? undefined : json(body), listId });
export const api = {
  lists: () => request<ShoppingList[]>("/api/lists"),
  createList: async (name: string) => { const list = await request<ShoppingList>("/api/lists", { method: "POST", body: json({ name }) }); recordAppEvent("list_created"); return list; },
  renameList: (listId: string, name: string) => request<ShoppingList>(`/api/lists/${listId}`, { method: "PATCH", body: json({ name }) }),
  deleteList: (listId: string) => request<void>(`/api/lists/${listId}`, { method: "DELETE" }),
  invitations: () => request<ListInvitation[]>("/api/invitations"),
  acceptInvitation: async (invitationId: string) => { const list = await request<ShoppingList>(`/api/invitations/${invitationId}/accept`, { method: "POST" }); recordAppEvent("invitation_accepted"); return list; },
  declineInvitation: (invitationId: string) => request<void>(`/api/invitations/${invitationId}/decline`, { method: "POST" }),
  sharing: (listId: string) => request<ListSharing>(`/api/lists/${listId}/sharing`),
  inviteToList: async (listId: string, email: string) => { const invitation = await request<ListSharing["invitations"][number]>(`/api/lists/${listId}/invitations`, { method: "POST", body: json({ email }) }); recordAppEvent("collaborator_invited"); return invitation; },
  revokeInvitation: (listId: string, invitationId: string) => request<void>(`/api/lists/${listId}/invitations/${invitationId}`, { method: "DELETE" }),
  removeMember: (listId: string, memberId: string) => request<void>(`/api/lists/${listId}/members/${memberId}`, { method: "DELETE" }),
  leaveList: (listId: string) => request<void>(`/api/lists/${listId}/leave`, { method: "POST" }),
  items: (listId: string, archived = false) => {
    const queue = getActiveQueue();
    const cached = queue?.hasPendingForList(listId) ? queue.queryClient.getQueryData<ShoppingItem[]>(["items", listId, archived]) : undefined;
    return cached ? Promise.resolve(cached) : request<ShoppingItem[]>(`/api/lists/${listId}/items?archived=${archived}`);
  },
  addItem: (listId: string, name: string, category: string, quantity: string) => {
    const id = clientId();
    const createdAt = new Date().toISOString();
    const item: ShoppingItem = { id, listId, name, category: category || null, quantity: quantity || null, completedAt: null, archivedAt: null, createdAt, updatedAt: createdAt };
    return queuedMutation(itemChange(listId, "", "POST", "", { name, category: category || null, quantity: quantity || null, clientId: id }), () => item, "item_added");
  },
  completeItem: (listId: string, itemId: string, completed: boolean) => queuedMutation(itemChange(listId, itemId, "PATCH", "", { completed }), () => cachedItem(listId, itemId)!, completed ? "item_completed" : "item_uncompleted"),
  updateItem: (listId: string, itemId: string, name: string, category: string, quantity: string) => queuedMutation(itemChange(listId, itemId, "PATCH", "", { name, category: category || null, quantity: quantity || null }), () => cachedItem(listId, itemId)!, "item_edited"),
  deleteItem: (listId: string, itemId: string) => queuedMutation(itemChange(listId, itemId, "DELETE"), () => undefined, "item_deleted"),
  deleteArchivedItems: (listId: string) => queuedMutation(itemChange(listId, "", "DELETE", "/archived"), () => ({ deleted: 0 }), "archived_items_cleared"),
  archiveItem: (listId: string, itemId: string) => queuedMutation(itemChange(listId, itemId, "POST", "/archive"), () => cachedItem(listId, itemId)!, "item_archived"),
  archiveCompletedItems: (listId: string) => queuedMutation(itemChange(listId, "", "POST", "/archive-completed"), () => ({ archived: 0 }), "completed_items_archived"),
  restoreItem: (listId: string, itemId: string) => queuedMutation(itemChange(listId, itemId, "POST", "/restore"), () => cachedItem(listId, itemId)!, "item_restored"),
};
