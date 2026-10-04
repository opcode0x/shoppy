import { z } from "zod";

export const COMMON_SHOPPING_CATEGORIES = [
  "Produce", "Dairy", "Meat & Seafood", "Bakery", "Pantry",
  "Frozen", "Beverages", "Snacks", "Household", "Personal Care",
] as const;

export const listInput = z.object({ name: z.string().trim().min(1).max(100) });
export const listInviteInput = z.object({ email: z.string().trim().toLowerCase().pipe(z.email()) });
export const itemInput = z.object({
  name: z.string().trim().min(1).max(160),
  category: z.string().trim().max(80).nullable().optional(),
  quantity: z.string().trim().max(40).nullable().optional(),
  clientId: z.string().regex(/^client-[a-zA-Z0-9-]+$/).max(100).optional(),
});
export const itemUpdate = itemInput.omit({ clientId: true }).partial().extend({ completed: z.boolean().optional() });
export type ShoppingList = { id: string; ownerId: string; name: string; createdAt: string; updatedAt: string; role: "owner" | "member" };
export type ListInvitation = { id: string; listId: string; listName: string; invitedByName: string; createdAt: string };
export type ListSharing = {
  owner: { id: string; name: string; email: string };
  members: Array<{ id: string; name: string; email: string; joinedAt: string }>;
  invitations: Array<{ id: string; email: string; createdAt: string }>;
};
export type ShoppingItem = {
  id: string; listId: string; name: string; category: string | null; quantity: string | null;
  completedAt: string | null; archivedAt: string | null; createdAt: string; updatedAt: string;
};
