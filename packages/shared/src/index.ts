import { z } from "zod";

export const COMMON_SHOPPING_CATEGORIES = [
  "Produce", "Dairy", "Meat & Seafood", "Bakery", "Pantry",
  "Frozen", "Beverages", "Snacks", "Household", "Personal Care",
] as const;

export const SHOPPING_LIST_ICONS = [
  "list.bullet", "basket.fill", "cart.fill", "bag.fill", "leaf.fill", "carrot.fill",
  "fork.knife", "takeoutbag.and.cup.and.straw.fill", "refrigerator.fill", "house.fill", "gift.fill", "pawprint.fill",
] as const;
export type ShoppingListIcon = typeof SHOPPING_LIST_ICONS[number];
const shoppingListIcon = z.enum(SHOPPING_LIST_ICONS);
export const listInput = z.object({ name: z.string().trim().min(1).max(100), icon: shoppingListIcon.nullable().optional() });
export const listUpdate = z.object({ name: z.string().trim().min(1).max(100).optional(), icon: shoppingListIcon.nullable().optional() })
  .refine(({ name, icon }) => name !== undefined || icon !== undefined, "Provide a list name or icon");
export const listInviteInput = z.object({ email: z.string().trim().toLowerCase().pipe(z.email()) });
export const itemInput = z.object({
  name: z.string().trim().min(1).max(160),
  category: z.string().trim().max(80).nullable().optional(),
  description: z.string().trim().max(200).nullable().optional(),
  quantity: z.string().trim().max(40).nullable().optional(),
  productUrl: z.url().max(2000).refine((value) => ["http:", "https:"].includes(new URL(value).protocol), "Use an HTTP or HTTPS link").nullable().optional(),
  clientId: z.string().regex(/^client-[a-zA-Z0-9-]+$/).max(100).optional(),
});
export const itemUpdate = itemInput.omit({ clientId: true }).partial().extend({ completed: z.boolean().optional() });
export const batchItemsInput = z.object({ items: z.array(itemInput.omit({ clientId: true })).min(1).max(100) });
export const batchItemIdsInput = z.object({ itemIds: z.array(z.string().min(1).max(200)).min(1).max(100) })
  .refine(({ itemIds }) => new Set(itemIds).size === itemIds.length, "Item IDs must be unique");
export type ShoppingList = { id: string; ownerId: string; name: string; icon: ShoppingListIcon | null; createdAt: string; updatedAt: string; role: "owner" | "member" };
export type ListInvitation = { id: string; listId: string; listName: string; invitedByName: string; createdAt: string };
export type ListSharing = {
  owner: { id: string; name: string; email: string };
  members: Array<{ id: string; name: string; email: string; joinedAt: string }>;
  invitations: Array<{ id: string; email: string; createdAt: string }>;
  shareLink: { token: string; createdAt: string } | null;
};
export type ShoppingItem = {
  id: string; listId: string; name: string; category: string | null; description: string | null;
  quantity: string | null; productUrl: string | null;
  completedAt: string | null; archivedAt: string | null; createdAt: string; updatedAt: string;
};
