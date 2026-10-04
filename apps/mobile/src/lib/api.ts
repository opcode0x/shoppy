import { createAuthClient } from "better-auth/react";
import { expoClient } from "@better-auth/expo/client";
import { apiKeyClient } from "@better-auth/api-key/client";
import * as SecureStore from "expo-secure-store";
import type { ListInvitation, ListSharing, ShoppingItem, ShoppingList } from "@shoppy/shared";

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

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const cookie = await authClient.getCookie();
  const response = await fetch(`${baseURL}${path}`, {
    ...init,
    credentials: "omit",
    headers: { "Content-Type": "application/json", Cookie: cookie ?? "", ...init.headers },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error ?? `Request failed (${response.status})`);
  }
  return response.status === 204 ? undefined as T : response.json();
}

const json = (body: unknown) => JSON.stringify(body);
export const api = {
  lists: () => request<ShoppingList[]>("/api/lists"),
  createList: (name: string) => request<ShoppingList>("/api/lists", { method: "POST", body: json({ name }) }),
  renameList: (listId: string, name: string) => request<ShoppingList>(`/api/lists/${listId}`, { method: "PATCH", body: json({ name }) }),
  deleteList: (listId: string) => request<void>(`/api/lists/${listId}`, { method: "DELETE" }),
  invitations: () => request<ListInvitation[]>("/api/invitations"),
  acceptInvitation: (invitationId: string) => request<ShoppingList>(`/api/invitations/${invitationId}/accept`, { method: "POST" }),
  declineInvitation: (invitationId: string) => request<void>(`/api/invitations/${invitationId}/decline`, { method: "POST" }),
  sharing: (listId: string) => request<ListSharing>(`/api/lists/${listId}/sharing`),
  inviteToList: (listId: string, email: string) => request<ListSharing["invitations"][number]>(`/api/lists/${listId}/invitations`, { method: "POST", body: json({ email }) }),
  revokeInvitation: (listId: string, invitationId: string) => request<void>(`/api/lists/${listId}/invitations/${invitationId}`, { method: "DELETE" }),
  removeMember: (listId: string, memberId: string) => request<void>(`/api/lists/${listId}/members/${memberId}`, { method: "DELETE" }),
  leaveList: (listId: string) => request<void>(`/api/lists/${listId}/leave`, { method: "POST" }),
  items: (listId: string, archived = false) => request<ShoppingItem[]>(`/api/lists/${listId}/items?archived=${archived}`),
  addItem: (listId: string, name: string, category: string, quantity: string) => request<ShoppingItem>(`/api/lists/${listId}/items`, { method: "POST", body: json({ name, category: category || null, quantity: quantity || null }) }),
  completeItem: (listId: string, itemId: string, completed: boolean) => request<ShoppingItem>(`/api/lists/${listId}/items/${itemId}`, { method: "PATCH", body: json({ completed }) }),
  updateItem: (listId: string, itemId: string, name: string, category: string, quantity: string) => request<ShoppingItem>(`/api/lists/${listId}/items/${itemId}`, { method: "PATCH", body: json({ name, category: category || null, quantity: quantity || null }) }),
  deleteItem: (listId: string, itemId: string) => request<void>(`/api/lists/${listId}/items/${itemId}`, { method: "DELETE" }),
  deleteArchivedItems: (listId: string) => request<{ deleted: number }>(`/api/lists/${listId}/items/archived`, { method: "DELETE" }),
  archiveItem: (listId: string, itemId: string) => request<ShoppingItem>(`/api/lists/${listId}/items/${itemId}/archive`, { method: "POST" }),
  archiveCompletedItems: (listId: string) => request<{ archived: number }>(`/api/lists/${listId}/items/archive-completed`, { method: "POST" }),
  restoreItem: (listId: string, itemId: string) => request<ShoppingItem>(`/api/lists/${listId}/items/${itemId}/restore`, { method: "POST" }),
};
