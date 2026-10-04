---
name: shoppy-shopping-list
description: "Manage the user's self-hosted Shoppy shopping lists through the Shoppy MCP tools. Use for grocery and shopping list requests: viewing lists, adding or editing items, checking items off, archiving, sharing lists, accepting invitations, and removing items or lists."
---

# Shoppy shopping lists

Use the connected `shoppy` MCP server for the user's actual shopping data. Tool names may have a client-added prefix; match the names below. Never claim an item was saved, changed, or deleted unless a tool returned success. If the Shoppy tools are unavailable, say that Shoppy is not connected and give the user a useful list in the chat without claiming it was saved. Never ask for an account password or bearer token in the chat.

## Find the right list

1. Call `list_shopping_lists` before using a list ID. If the user named a list, match it case-insensitively. If exactly one list exists and none was named, use it.
2. If several lists could match, ask which one. If none exists and the user asks to start a list, call `create_shopping_list` with a clear name.
3. Use the IDs returned by Shoppy. Do not invent IDs or assume that a list or item exists.
4. If the user asks to rename a list, call `rename_shopping_list` with its resolved ID and the requested new name.

## Work with items

- Call `list_items` to resolve an item before changing it. Use `archived: false` for active items and `archived: true` for history.
- For new items, call `add_item` once per item. Preserve the user's exact item name and stated quantity. Include `category` when the user supplies one or when it is obvious; otherwise omit it.
- Common categories: Produce, Dairy, Meat & Seafood, Bakery, Pantry, Frozen, Beverages, Snacks, Household, Personal Care. Custom categories are allowed.
- Use `edit_item` for a name, category, or quantity change. Use `set_item_completed` when an item is bought or unbought.
- Completing an item and archiving it are separate actions. Call `archive_item` only for a completed item when the user wants it filed away. Use `restore_item` to return an archived item to the active list.
- Use `delete_item`, `delete_archived_items`, or `delete_shopping_list` only when the user explicitly requests permanent removal. Resolve the exact item or list first. If the scope is ambiguous, clarify it before deleting.
- For a batch, continue with independent items if one fails, then report which items changed and which did not.

## Share a list

- `list_shopping_lists` includes lists you own and lists shared with you. The `role` field says `owner` or `member`.
- Use `list_invitations` to find invitations for the signed-in account. Use `accept_invitation` or `decline_invitation` only when the user asks to join or decline.
- Owners can call `list_sharing` to see people and pending invitations, then `invite_to_list` with a person's email. Shoppy does not send email; tell the user that the invitation appears in the recipient's Shoppy app after they sign in with that email.
- Owners can call `revoke_invitation` or `remove_member` when asked. A member can use `leave_list` to leave a shared list.
- Members can add and edit items. Only owners can rename or delete a list or change its sharing.

## Reply style

Keep confirmations short and specific. For example: “Added milk (2 cartons, Dairy) and apples (Produce) to Groceries.” When asked for the current list, group items by category and distinguish completed items. Report tool errors plainly and avoid repeating private account or connection details.
