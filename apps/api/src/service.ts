import { randomBytes, randomUUID } from "node:crypto";
import { sql, type Selectable } from "kysely";
import { batchItemIdsInput, batchItemsInput, itemInput, itemUpdate, listInput, listUpdate, listInviteInput } from "@shoppy/shared";
import { db, type ShoppingDatabase } from "./db.js";
import { publishChange } from "./events.js";
import { queuePush } from "./push.js";

export class NotFoundError extends Error {}
export class ConflictError extends Error {}
export class ForbiddenError extends Error {}
const now = () => new Date().toISOString();
type ListRow = Selectable<ShoppingDatabase["shopping_lists"]>;
type ItemRow = Selectable<ShoppingDatabase["shopping_items"]>;
const listView = (row: ListRow, userId: string) => ({ id: row.id, ownerId: row.owner_id, name: row.name, icon: row.icon, createdAt: row.created_at, updatedAt: row.updated_at, role: row.owner_id === userId ? "owner" as const : "member" as const });
const itemView = (row: ItemRow) => ({ id: row.id, listId: row.list_id, name: row.name, category: row.category, description: row.description, quantity: row.quantity, productUrl: row.product_url, completedAt: row.completed_at, archivedAt: row.archived_at, createdAt: row.created_at, updatedAt: row.updated_at });
const userIdForEmail = async (email: string) => (await db.selectFrom("user").select("id").where(sql`lower(email)`, "=", email).executeTakeFirst())?.id;
const listAudience = async (listId: string) => {
  const list = await db.selectFrom("shopping_lists").select("owner_id").where("id", "=", listId).executeTakeFirst();
  const members = await db.selectFrom("shopping_list_members").select("user_id").where("list_id", "=", listId).execute();
  return [...(list ? [list.owner_id] : []), ...members.map((member) => member.user_id)];
};
const announceList = async (listId: string, extraUserIds: string[] = []) => publishChange([...await listAudience(listId), ...extraUserIds], { listId });
const announceItems = async (actorId: string, listId: string, kind: "added" | "removed", count: number) => {
  try { await queuePush(await listAudience(listId), actorId, listId, kind, count); }
  catch (error) { console.error("Could not queue item push", error); }
};
const currentUser = async (userId: string) => {
  const user = await db.selectFrom("user").selectAll().where("id", "=", userId).executeTakeFirst();
  if (!user) throw new NotFoundError("User not found");
  return user;
};
const requireOwner = async (userId: string, listId: string) => {
  const list = await getShoppingList(userId, listId);
  if (list.ownerId !== userId) throw new ForbiddenError("Only the list owner can do this");
  return list;
};

export async function listShoppingLists(userId: string) {
  const rows = await db.selectFrom("shopping_lists").selectAll().where((eb) => eb.or([
    eb("owner_id", "=", userId),
    eb("id", "in", db.selectFrom("shopping_list_members").select("list_id").where("user_id", "=", userId)),
  ])).orderBy("updated_at", "desc").execute();
  return rows.map((row) => listView(row, userId));
}

export async function createShoppingList(ownerId: string, input: unknown) {
  const { name, icon } = listInput.parse(input);
  const date = now();
  const row: ListRow = { id: randomUUID(), owner_id: ownerId, name, icon: icon ?? null, created_at: date, updated_at: date };
  await db.insertInto("shopping_lists").values(row).execute();
  await announceList(row.id);
  return listView(row, ownerId);
}

export async function getShoppingList(userId: string, listId: string) {
  const row = await db.selectFrom("shopping_lists").selectAll().where("id", "=", listId).executeTakeFirst();
  if (!row) throw new NotFoundError("Shopping list not found");
  if (row.owner_id !== userId) {
    const member = await db.selectFrom("shopping_list_members").select("user_id").where("list_id", "=", listId).where("user_id", "=", userId).executeTakeFirst();
    if (!member) throw new NotFoundError("Shopping list not found");
  }
  return listView(row, userId);
}

export async function renameShoppingList(ownerId: string, listId: string, input: unknown) {
  await requireOwner(ownerId, listId);
  const { name, icon } = listUpdate.parse(input);
  await db.updateTable("shopping_lists").set({ ...(name !== undefined ? { name } : {}), ...(icon !== undefined ? { icon } : {}), updated_at: now() }).where("id", "=", listId).execute();
  await announceList(listId);
  return getShoppingList(ownerId, listId);
}

export async function deleteShoppingList(ownerId: string, listId: string) {
  await requireOwner(ownerId, listId);
  const audience = await listAudience(listId);
  await db.deleteFrom("shopping_lists").where("id", "=", listId).execute();
  publishChange(audience, { listId });
}

export async function listSharing(userId: string, listId: string) {
  const list = await getShoppingList(userId, listId);
  const owner = await currentUser(list.ownerId);
  const members = await db.selectFrom("shopping_list_members as m").innerJoin("user as u", "u.id", "m.user_id")
    .select(["u.id", "u.name", "u.email", "m.joined_at as joinedAt"]).where("m.list_id", "=", listId).orderBy("m.joined_at").execute();
  const invitations = list.ownerId === userId
    ? (await db.selectFrom("shopping_list_invitations").selectAll().where("list_id", "=", listId).orderBy("created_at").execute())
      .map((row) => ({ id: row.id, email: row.email, createdAt: row.created_at }))
    : [];
  const shareLink = list.ownerId === userId
    ? await db.selectFrom("shopping_list_share_links").select(["token", "created_at as createdAt"]).where("list_id", "=", listId).executeTakeFirst()
    : undefined;
  return { owner: { id: owner.id, name: owner.name, email: owner.email }, members, invitations, shareLink: shareLink ?? null };
}

export async function createShareLink(userId: string, listId: string) {
  await requireOwner(userId, listId);
  const token = randomBytes(32).toString("hex");
  const createdAt = now();
  await db.insertInto("shopping_list_share_links").values({ list_id: listId, token, created_at: createdAt })
    .onConflict((oc) => oc.column("list_id").doNothing()).execute();
  return (await db.selectFrom("shopping_list_share_links").select(["token", "created_at as createdAt"]).where("list_id", "=", listId).executeTakeFirstOrThrow());
}

export async function revokeShareLink(userId: string, listId: string) {
  await requireOwner(userId, listId);
  await db.deleteFrom("shopping_list_share_links").where("list_id", "=", listId).execute();
}

export async function getShareLinkInvitation(userId: string, token: string) {
  await currentUser(userId);
  const row = await db.selectFrom("shopping_list_share_links as s")
    .innerJoin("shopping_lists as l", "l.id", "s.list_id")
    .innerJoin("user as u", "u.id", "l.owner_id")
    .select(["l.id as listId", "l.name as listName", "l.owner_id as ownerId", "u.name as invitedByName"])
    .where("s.token", "=", token).executeTakeFirst();
  if (!row) throw new NotFoundError("Share link is no longer valid");
  const member = await db.selectFrom("shopping_list_members").select("user_id").where("list_id", "=", row.listId).where("user_id", "=", userId).executeTakeFirst();
  return { listId: row.listId, listName: row.listName, invitedByName: row.invitedByName, alreadyJoined: row.ownerId === userId || !!member };
}

export async function acceptShareLink(userId: string, token: string) {
  const invitation = await getShareLinkInvitation(userId, token);
  if (!invitation.alreadyJoined) {
    const email = (await currentUser(userId)).email.toLowerCase();
    await db.transaction().execute(async (trx) => {
      await trx.insertInto("shopping_list_members").values({ list_id: invitation.listId, user_id: userId, joined_at: now() })
        .onConflict((oc) => oc.columns(["list_id", "user_id"]).doNothing()).execute();
      await trx.deleteFrom("shopping_list_invitations").where("list_id", "=", invitation.listId).where("email", "=", email).execute();
    });
    await announceList(invitation.listId, [userId]);
  }
  return getShoppingList(userId, invitation.listId);
}

export async function inviteToList(userId: string, listId: string, input: unknown) {
  const list = await requireOwner(userId, listId);
  const { email } = listInviteInput.parse(input);
  const owner = await currentUser(userId);
  if (email === owner.email.toLowerCase()) throw new ConflictError("You already own this list");
  const invitedUser = await userIdForEmail(email);
  if (invitedUser && await db.selectFrom("shopping_list_members").select("user_id").where("list_id", "=", listId).where("user_id", "=", invitedUser).executeTakeFirst()) throw new ConflictError("This person already has access");
  if (await db.selectFrom("shopping_list_invitations").select("id").where("list_id", "=", listId).where("email", "=", email).executeTakeFirst()) throw new ConflictError("An invitation is already pending");
  const row = { id: randomUUID(), list_id: list.id, email, invited_by: userId, created_at: now() };
  await db.insertInto("shopping_list_invitations").values(row).execute();
  await announceList(listId, invitedUser ? [invitedUser] : []);
  if (invitedUser) try { await queuePush([invitedUser], userId, listId, "invitation"); }
  catch (error) { console.error("Could not queue invitation push", error); }
  return { id: row.id, email: row.email, createdAt: row.created_at };
}

export async function revokeInvitation(userId: string, listId: string, invitationId: string) {
  await requireOwner(userId, listId);
  const invitation = await db.selectFrom("shopping_list_invitations").select("email").where("id", "=", invitationId).where("list_id", "=", listId).executeTakeFirst();
  if (!invitation) throw new NotFoundError("Invitation not found");
  await db.deleteFrom("shopping_list_invitations").where("id", "=", invitationId).where("list_id", "=", listId).execute();
  const invitee = await userIdForEmail(invitation.email);
  await announceList(listId, invitee ? [invitee] : []);
}

export async function listInvitationsForUser(userId: string) {
  const email = (await currentUser(userId)).email.toLowerCase();
  return db.selectFrom("shopping_list_invitations as i")
    .innerJoin("shopping_lists as l", "l.id", "i.list_id")
    .innerJoin("user as u", "u.id", "i.invited_by")
    .select(["i.id", "l.id as listId", "l.name as listName", "u.name as invitedByName", "i.created_at as createdAt"])
    .where("i.email", "=", email).orderBy("i.created_at", "desc").execute();
}

const invitationForUser = async (userId: string, invitationId: string) => {
  const email = (await currentUser(userId)).email.toLowerCase();
  const invitation = await db.selectFrom("shopping_list_invitations").selectAll().where("id", "=", invitationId).where("email", "=", email).executeTakeFirst();
  if (!invitation) throw new NotFoundError("Invitation not found");
  return invitation;
};

export async function acceptInvitation(userId: string, invitationId: string) {
  const invitation = await invitationForUser(userId, invitationId);
  await db.transaction().execute(async (trx) => {
    await trx.insertInto("shopping_list_members").values({ list_id: invitation.list_id, user_id: userId, joined_at: now() })
      .onConflict((oc) => oc.columns(["list_id", "user_id"]).doNothing()).execute();
    await trx.deleteFrom("shopping_list_invitations").where("id", "=", invitationId).execute();
  });
  await announceList(invitation.list_id, [userId]);
  return getShoppingList(userId, invitation.list_id);
}

export async function declineInvitation(userId: string, invitationId: string) {
  const invitation = await invitationForUser(userId, invitationId);
  await db.deleteFrom("shopping_list_invitations").where("id", "=", invitationId).execute();
  await announceList(invitation.list_id, [userId]);
}

export async function removeMember(userId: string, listId: string, memberId: string) {
  await requireOwner(userId, listId);
  const result = await db.deleteFrom("shopping_list_members").where("list_id", "=", listId).where("user_id", "=", memberId).executeTakeFirstOrThrow();
  if (!result.numDeletedRows) throw new NotFoundError("Member not found");
  await announceList(listId, [memberId]);
}

export async function leaveList(userId: string, listId: string) {
  const list = await getShoppingList(userId, listId);
  if (list.ownerId === userId) throw new ConflictError("The owner cannot leave the list");
  await db.deleteFrom("shopping_list_members").where("list_id", "=", listId).where("user_id", "=", userId).execute();
  await announceList(listId, [userId]);
}

export async function listShoppingItems(userId: string, listId: string, archived = false) {
  await getShoppingList(userId, listId);
  const rows = await db.selectFrom("shopping_items").selectAll().where("list_id", "=", listId)
    .where("archived_at", archived ? "is not" : "is", null).orderBy("created_at").orderBy("id").execute();
  return rows.map(itemView);
}

export async function addShoppingItem(userId: string, listId: string, input: unknown) {
  await getShoppingList(userId, listId);
  const parsed = itemInput.parse(input);
  if (parsed.clientId) {
    const existing = await db.selectFrom("shopping_items").selectAll().where("id", "=", parsed.clientId).executeTakeFirst();
    if (existing) {
      if (existing.list_id !== listId) throw new ConflictError("Item ID is already in use");
      return itemView(existing);
    }
  }
  const date = now();
  const row: ItemRow = { id: parsed.clientId ?? randomUUID(), list_id: listId, name: parsed.name, category: parsed.category ?? null, description: parsed.description ?? null, quantity: parsed.quantity ?? null, product_url: parsed.productUrl ?? null, completed_at: null, archived_at: null, created_at: date, updated_at: date };
  await db.insertInto("shopping_items").values(row).execute();
  await db.updateTable("shopping_lists").set({ updated_at: date }).where("id", "=", listId).execute();
  await announceList(listId);
  await announceItems(userId, listId, "added", 1);
  return itemView(row);
}

export async function addShoppingItems(userId: string, listId: string, input: unknown) {
  const { items } = batchItemsInput.parse(input);
  await getShoppingList(userId, listId);
  const date = now();
  const rows: ItemRow[] = items.map((item) => ({
    id: randomUUID(), list_id: listId, name: item.name, category: item.category ?? null,
    description: item.description ?? null, quantity: item.quantity ?? null, product_url: item.productUrl ?? null,
    completed_at: null, archived_at: null, created_at: date, updated_at: date,
  }));
  await db.transaction().execute(async (trx) => {
    await trx.insertInto("shopping_items").values(rows).execute();
    await trx.updateTable("shopping_lists").set({ updated_at: date }).where("id", "=", listId).execute();
  });
  await announceList(listId);
  await announceItems(userId, listId, "added", rows.length);
  return rows.map(itemView);
}

export async function deleteShoppingItems(userId: string, listId: string, input: unknown) {
  const { itemIds } = batchItemIdsInput.parse(input);
  await getShoppingList(userId, listId);
  const date = now();
  await db.transaction().execute(async (trx) => {
    const existing = await trx.selectFrom("shopping_items").select("id").where("list_id", "=", listId).where("id", "in", itemIds).execute();
    if (existing.length !== itemIds.length) throw new NotFoundError("One or more items were not found in this list");
    await trx.deleteFrom("shopping_items").where("list_id", "=", listId).where("id", "in", itemIds).execute();
    await trx.updateTable("shopping_lists").set({ updated_at: date }).where("id", "=", listId).execute();
  });
  await announceList(listId);
  await announceItems(userId, listId, "removed", itemIds.length);
  return { deleted: itemIds.length };
}

export async function archiveShoppingItems(userId: string, listId: string, input: unknown) {
  const { itemIds } = batchItemIdsInput.parse(input);
  await getShoppingList(userId, listId);
  const date = now();
  const rows = await db.transaction().execute(async (trx) => {
    const existing = await trx.selectFrom("shopping_items").selectAll().where("list_id", "=", listId).where("id", "in", itemIds).execute();
    if (existing.length !== itemIds.length) throw new NotFoundError("One or more items were not found in this list");
    if (existing.some((item) => !item.completed_at || item.archived_at)) throw new ConflictError("All selected items must be completed and active before archiving");
    await trx.updateTable("shopping_items").set({ archived_at: date, updated_at: date }).where("list_id", "=", listId).where("id", "in", itemIds).execute();
    await trx.updateTable("shopping_lists").set({ updated_at: date }).where("id", "=", listId).execute();
    return existing.map((item) => itemView({ ...item, archived_at: date, updated_at: date }));
  });
  await announceList(listId);
  return rows;
}

export async function getShoppingItem(userId: string, listId: string, itemId: string) {
  await getShoppingList(userId, listId);
  const row = await db.selectFrom("shopping_items").selectAll().where("id", "=", itemId).where("list_id", "=", listId).executeTakeFirst();
  if (!row) throw new NotFoundError("Item not found");
  return itemView(row);
}

export async function updateShoppingItem(userId: string, listId: string, itemId: string, input: unknown) {
  const current = await getShoppingItem(userId, listId, itemId);
  const parsed = itemUpdate.parse(input);
  if (current.archivedAt) throw new ConflictError("Archived items cannot be edited");
  const date = now();
  await db.updateTable("shopping_items").set({
    ...(parsed.name !== undefined ? { name: parsed.name } : {}),
    ...(parsed.category !== undefined ? { category: parsed.category } : {}),
    ...(parsed.description !== undefined ? { description: parsed.description } : {}),
    ...(parsed.quantity !== undefined ? { quantity: parsed.quantity } : {}),
    ...(parsed.productUrl !== undefined ? { product_url: parsed.productUrl } : {}),
    ...(parsed.completed !== undefined ? { completed_at: parsed.completed ? current.completedAt ?? date : null } : {}),
    updated_at: date,
  }).where("id", "=", itemId).execute();
  await db.updateTable("shopping_lists").set({ updated_at: date }).where("id", "=", listId).execute();
  await announceList(listId);
  return getShoppingItem(userId, listId, itemId);
}

export async function archiveShoppingItem(userId: string, listId: string, itemId: string) {
  const item = await getShoppingItem(userId, listId, itemId);
  if (!item.completedAt) throw new ConflictError("Complete an item before archiving it");
  const date = now();
  await db.updateTable("shopping_items").set({ archived_at: date, updated_at: date }).where("id", "=", itemId).execute();
  await announceList(listId);
  return getShoppingItem(userId, listId, itemId);
}

export async function archiveCompletedItems(userId: string, listId: string) {
  await getShoppingList(userId, listId);
  const date = now();
  const archived = await db.transaction().execute(async (trx) => {
    const result = await trx.updateTable("shopping_items").set({ archived_at: date, updated_at: date })
      .where("list_id", "=", listId).where("archived_at", "is", null).where("completed_at", "is not", null).executeTakeFirstOrThrow();
    if (result.numUpdatedRows) await trx.updateTable("shopping_lists").set({ updated_at: date }).where("id", "=", listId).execute();
    return Number(result.numUpdatedRows);
  });
  if (archived) await announceList(listId);
  return { archived };
}

export async function restoreShoppingItem(userId: string, listId: string, itemId: string) {
  await getShoppingItem(userId, listId, itemId);
  await db.updateTable("shopping_items").set({ archived_at: null, updated_at: now() }).where("id", "=", itemId).execute();
  await announceList(listId);
  return getShoppingItem(userId, listId, itemId);
}

export async function deleteShoppingItem(userId: string, listId: string, itemId: string) {
  await getShoppingItem(userId, listId, itemId);
  await db.deleteFrom("shopping_items").where("id", "=", itemId).execute();
  await db.updateTable("shopping_lists").set({ updated_at: now() }).where("id", "=", listId).execute();
  await announceList(listId);
  await announceItems(userId, listId, "removed", 1);
}

export async function deleteArchivedItems(userId: string, listId: string) {
  await getShoppingList(userId, listId);
  const result = await db.deleteFrom("shopping_items").where("list_id", "=", listId).where("archived_at", "is not", null).executeTakeFirstOrThrow();
  const deleted = Number(result.numDeletedRows);
  if (deleted) {
    await db.updateTable("shopping_lists").set({ updated_at: now() }).where("id", "=", listId).execute();
    await announceList(listId);
  }
  return { deleted };
}
