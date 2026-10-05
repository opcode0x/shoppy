import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { batchItemIdsInput, batchItemsInput, SHOPPING_LIST_ICONS } from "@shoppy/shared";
import { mcpResource } from "./auth.js";
import { acceptInvitation, addShoppingItem, addShoppingItems, archiveCompletedItems, archiveShoppingItem, archiveShoppingItems, createShoppingList, declineInvitation, deleteArchivedItems, deleteShoppingItem, deleteShoppingItems, deleteShoppingList, inviteToList, leaveList, listInvitationsForUser, listSharing, listShoppingItems, listShoppingLists, removeMember, renameShoppingList, restoreShoppingItem, revokeInvitation, updateShoppingItem } from "./service.js";

const result = (value: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(value) }] });

export function createMcpServer(userId: string) {
  const server = new McpServer({ name: "shoppy", title: "Shoppy", version: "1.0.0", description: "Shopping lists, items, and sharing", icons: [{ src: new URL("/mcp-icon.png", mcpResource).href, mimeType: "image/png", sizes: ["48x48"] }] });
  const readOnly = { readOnlyHint: true, openWorldHint: false } as const;
  server.registerTool("list_shopping_lists", { description: "List your shopping lists", annotations: readOnly }, async () => result(await listShoppingLists(userId)));
  server.registerTool("create_shopping_list", { description: "Create a shopping list", inputSchema: { name: z.string().min(1), icon: z.enum(SHOPPING_LIST_ICONS).nullable().optional() } }, async ({ name, icon }) => result(await createShoppingList(userId, { name, icon })));
  server.registerTool("rename_shopping_list", { description: "Rename a shopping list", inputSchema: { listId: z.string(), name: z.string().min(1) } }, async ({ listId, name }) => result(await renameShoppingList(userId, listId, { name })));
  server.registerTool("update_shopping_list_appearance", { description: "Change the icon of a shopping list you own", inputSchema: { listId: z.string(), icon: z.enum(SHOPPING_LIST_ICONS).nullable() } }, async ({ listId, icon }) => result(await renameShoppingList(userId, listId, { icon })));
  server.registerTool("delete_shopping_list", { description: "Delete a shopping list and its items", inputSchema: { listId: z.string() } }, async ({ listId }) => { await deleteShoppingList(userId, listId); return result({ deleted: true }); });
  server.registerTool("list_invitations", { description: "List invitations sent to your Shoppy account", annotations: readOnly }, async () => result(await listInvitationsForUser(userId)));
  server.registerTool("accept_invitation", { description: "Accept an invitation to collaborate on a list", inputSchema: { invitationId: z.string() } }, async ({ invitationId }) => result(await acceptInvitation(userId, invitationId)));
  server.registerTool("decline_invitation", { description: "Decline an invitation to collaborate on a list", inputSchema: { invitationId: z.string() } }, async ({ invitationId }) => { await declineInvitation(userId, invitationId); return result({ declined: true }); });
  server.registerTool("list_sharing", { description: "Show the owner, members, and pending invitations of a shopping list", annotations: readOnly, inputSchema: { listId: z.string() } }, async ({ listId }) => result(await listSharing(userId, listId)));
  server.registerTool("invite_to_list", { description: "Invite someone by email to collaborate on a shopping list. The invitation appears in their Shoppy app; no email is sent.", inputSchema: { listId: z.string(), email: z.email() } }, async ({ listId, email }) => result(await inviteToList(userId, listId, { email })));
  server.registerTool("revoke_invitation", { description: "Cancel a pending shopping-list invitation", inputSchema: { listId: z.string(), invitationId: z.string() } }, async ({ listId, invitationId }) => { await revokeInvitation(userId, listId, invitationId); return result({ revoked: true }); });
  server.registerTool("remove_member", { description: "Remove a collaborator from a list you own", inputSchema: { listId: z.string(), memberId: z.string() } }, async ({ listId, memberId }) => { await removeMember(userId, listId, memberId); return result({ removed: true }); });
  server.registerTool("leave_list", { description: "Leave a shopping list that was shared with you", inputSchema: { listId: z.string() } }, async ({ listId }) => { await leaveList(userId, listId); return result({ left: true }); });
  server.registerTool("list_items", { description: "List items in a shopping list", annotations: readOnly, inputSchema: { listId: z.string(), archived: z.boolean().optional() } }, async ({ listId, archived }) => result(await listShoppingItems(userId, listId, archived)));
  server.registerTool("add_item", { description: "Add an item to a shopping list", inputSchema: { listId: z.string(), name: z.string().min(1), category: z.string().optional(), description: z.string().optional() } }, async ({ listId, name, category, description }) => result(await addShoppingItem(userId, listId, { name, category, description })));
  server.registerTool("add_items", { description: "Add 1 to 100 items to a shopping list in one operation", annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false }, inputSchema: { listId: z.string(), ...batchItemsInput.shape } }, async ({ listId, items }) => result(await addShoppingItems(userId, listId, { items })));
  server.registerTool("set_item_completed", { description: "Mark an item completed or incomplete", inputSchema: { listId: z.string(), itemId: z.string(), completed: z.boolean() } }, async ({ listId, itemId, completed }) => result(await updateShoppingItem(userId, listId, itemId, { completed })));
  server.registerTool("edit_item", { description: "Edit an item's name, category, or description", inputSchema: { listId: z.string(), itemId: z.string(), name: z.string().optional(), category: z.string().nullable().optional(), description: z.string().nullable().optional() } }, async ({ listId, itemId, name, category, description }) => result(await updateShoppingItem(userId, listId, itemId, { name, category, description })));
  server.registerTool("archive_item", { description: "Archive a completed item", inputSchema: { listId: z.string(), itemId: z.string() } }, async ({ listId, itemId }) => result(await archiveShoppingItem(userId, listId, itemId)));
  server.registerTool("archive_items", { description: "Archive selected completed active items in one operation", annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false }, inputSchema: { listId: z.string(), ...batchItemIdsInput.shape } }, async ({ listId, itemIds }) => result(await archiveShoppingItems(userId, listId, { itemIds })));
  server.registerTool("archive_completed_items", { description: "Archive all completed active items in a shopping list", inputSchema: { listId: z.string() } }, async ({ listId }) => result(await archiveCompletedItems(userId, listId)));
  server.registerTool("restore_item", { description: "Restore an archived item", inputSchema: { listId: z.string(), itemId: z.string() } }, async ({ listId, itemId }) => result(await restoreShoppingItem(userId, listId, itemId)));
  server.registerTool("delete_item", { description: "Delete an item", inputSchema: { listId: z.string(), itemId: z.string() } }, async ({ listId, itemId }) => { await deleteShoppingItem(userId, listId, itemId); return result({ deleted: true }); });
  server.registerTool("delete_items", { description: "Permanently delete selected items in one operation", annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false }, inputSchema: { listId: z.string(), ...batchItemIdsInput.shape } }, async ({ listId, itemIds }) => result(await deleteShoppingItems(userId, listId, { itemIds })));
  server.registerTool("delete_archived_items", { description: "Permanently remove all archived items from a list", inputSchema: { listId: z.string() } }, async ({ listId }) => result(await deleteArchivedItems(userId, listId)));
  return server;
}

export function handleMcp(request: Request, userId: string) {
  return createMcpHandler(() => createMcpServer(userId)).fetch(request);
}
