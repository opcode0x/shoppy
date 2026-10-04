import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { itemInput, itemUpdate, listInput, listInviteInput } from "@shoppy/shared";
import { db, items, listInvitations, listMembers, lists, users } from "./db.js";
import { publishChange } from "./events.js";

export class NotFoundError extends Error {}
export class ConflictError extends Error {}
export class ForbiddenError extends Error {}
const now = () => new Date().toISOString();
const listAudience = (listId: string) => {
  const list = db.select({ ownerId: lists.ownerId }).from(lists).where(eq(lists.id, listId)).get();
  const members = db.select({ userId: listMembers.userId }).from(listMembers).where(eq(listMembers.listId, listId)).all();
  return [...(list ? [list.ownerId] : []), ...members.map((member) => member.userId)];
};
const announceList = (listId: string, extraUserIds: string[] = []) => publishChange([...listAudience(listId), ...extraUserIds], { listId });
const userIdForEmail = (email: string) => db.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = ${email}`).get()?.id;
const listView = (list: typeof lists.$inferSelect, userId: string) => ({ ...list, role: list.ownerId === userId ? "owner" as const : "member" as const });
const currentUser = (userId: string) => {
  const user = db.select().from(users).where(eq(users.id, userId)).get();
  if (!user) throw new NotFoundError("User not found");
  return user;
};
const requireOwner = (userId: string, listId: string) => {
  const list = getShoppingList(userId, listId);
  if (list.ownerId !== userId) throw new ForbiddenError("Only the list owner can do this");
  return list;
};

export function listShoppingLists(userId: string) {
  const sharedIds = db.select({ listId: listMembers.listId }).from(listMembers).where(eq(listMembers.userId, userId));
  return db.select().from(lists).where(or(eq(lists.ownerId, userId), inArray(lists.id, sharedIds))).orderBy(desc(lists.updatedAt)).all().map((list) => listView(list, userId));
}

export function createShoppingList(ownerId: string, input: unknown) {
  const { name } = listInput.parse(input);
  const date = now();
  const list = { id: randomUUID(), ownerId, name, createdAt: date, updatedAt: date };
  db.insert(lists).values(list).run();
  announceList(list.id);
  return listView(list, ownerId);
}

export function getShoppingList(userId: string, listId: string) {
  const list = db.select().from(lists).where(eq(lists.id, listId)).get();
  if (!list || (list.ownerId !== userId && !db.select({ userId: listMembers.userId }).from(listMembers).where(and(eq(listMembers.listId, listId), eq(listMembers.userId, userId))).get())) throw new NotFoundError("Shopping list not found");
  return listView(list, userId);
}

export function renameShoppingList(ownerId: string, listId: string, input: unknown) {
  requireOwner(ownerId, listId);
  const { name } = listInput.parse(input);
  db.update(lists).set({ name, updatedAt: now() }).where(eq(lists.id, listId)).run();
  announceList(listId);
  return getShoppingList(ownerId, listId);
}

export function deleteShoppingList(ownerId: string, listId: string) {
  requireOwner(ownerId, listId);
  const audience = listAudience(listId);
  db.delete(lists).where(eq(lists.id, listId)).run();
  publishChange(audience, { listId });
}

export function listSharing(userId: string, listId: string) {
  const list = getShoppingList(userId, listId);
  const owner = currentUser(list.ownerId);
  const members = db.select({ id: users.id, name: users.name, email: users.email, joinedAt: listMembers.joinedAt })
    .from(listMembers).innerJoin(users, eq(users.id, listMembers.userId)).where(eq(listMembers.listId, listId)).orderBy(listMembers.joinedAt).all();
  const invitations = list.ownerId === userId
    ? db.select({ id: listInvitations.id, email: listInvitations.email, createdAt: listInvitations.createdAt }).from(listInvitations).where(eq(listInvitations.listId, listId)).orderBy(listInvitations.createdAt).all()
    : [];
  return { owner: { id: owner.id, name: owner.name, email: owner.email }, members, invitations };
}

export function inviteToList(userId: string, listId: string, input: unknown) {
  const list = requireOwner(userId, listId);
  const { email } = listInviteInput.parse(input);
  const owner = currentUser(userId);
  if (email === owner.email.toLowerCase()) throw new ConflictError("You already own this list");
  const invitedUser = db.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = ${email}`).get();
  if (invitedUser && db.select().from(listMembers).where(and(eq(listMembers.listId, listId), eq(listMembers.userId, invitedUser.id))).get()) throw new ConflictError("This person already has access");
  if (db.select().from(listInvitations).where(and(eq(listInvitations.listId, listId), eq(listInvitations.email, email))).get()) throw new ConflictError("An invitation is already pending");
  const invitation = { id: randomUUID(), listId: list.id, email, invitedBy: userId, createdAt: now() };
  db.insert(listInvitations).values(invitation).run();
  announceList(listId, invitedUser ? [invitedUser.id] : []);
  return { id: invitation.id, email: invitation.email, createdAt: invitation.createdAt };
}

export function revokeInvitation(userId: string, listId: string, invitationId: string) {
  requireOwner(userId, listId);
  const invitation = db.select({ email: listInvitations.email }).from(listInvitations).where(and(eq(listInvitations.id, invitationId), eq(listInvitations.listId, listId))).get();
  const result = db.delete(listInvitations).where(and(eq(listInvitations.id, invitationId), eq(listInvitations.listId, listId))).run();
  if (!result.changes) throw new NotFoundError("Invitation not found");
  const invitee = invitation && userIdForEmail(invitation.email);
  announceList(listId, invitee ? [invitee] : []);
}

export function listInvitationsForUser(userId: string) {
  const email = currentUser(userId).email.toLowerCase();
  return db.select({ id: listInvitations.id, listId: lists.id, listName: lists.name, invitedByName: users.name, createdAt: listInvitations.createdAt })
    .from(listInvitations).innerJoin(lists, eq(lists.id, listInvitations.listId)).innerJoin(users, eq(users.id, listInvitations.invitedBy))
    .where(eq(listInvitations.email, email)).orderBy(desc(listInvitations.createdAt)).all();
}

const invitationForUser = (userId: string, invitationId: string) => {
  const email = currentUser(userId).email.toLowerCase();
  const invitation = db.select().from(listInvitations).where(and(eq(listInvitations.id, invitationId), eq(listInvitations.email, email))).get();
  if (!invitation) throw new NotFoundError("Invitation not found");
  return invitation;
};

export function acceptInvitation(userId: string, invitationId: string) {
  const invitation = invitationForUser(userId, invitationId);
  db.transaction((tx) => {
    tx.insert(listMembers).values({ listId: invitation.listId, userId, joinedAt: now() }).onConflictDoNothing().run();
    tx.delete(listInvitations).where(eq(listInvitations.id, invitationId)).run();
  });
  announceList(invitation.listId, [userId]);
  return getShoppingList(userId, invitation.listId);
}

export function declineInvitation(userId: string, invitationId: string) {
  const invitation = invitationForUser(userId, invitationId);
  db.delete(listInvitations).where(eq(listInvitations.id, invitationId)).run();
  announceList(invitation.listId, [userId]);
}

export function removeMember(userId: string, listId: string, memberId: string) {
  requireOwner(userId, listId);
  const result = db.delete(listMembers).where(and(eq(listMembers.listId, listId), eq(listMembers.userId, memberId))).run();
  if (!result.changes) throw new NotFoundError("Member not found");
  announceList(listId, [memberId]);
}

export function leaveList(userId: string, listId: string) {
  const list = getShoppingList(userId, listId);
  if (list.ownerId === userId) throw new ConflictError("The owner cannot leave the list");
  db.delete(listMembers).where(and(eq(listMembers.listId, listId), eq(listMembers.userId, userId))).run();
  announceList(listId, [userId]);
}

export function listShoppingItems(ownerId: string, listId: string, archived = false) {
  getShoppingList(ownerId, listId);
  return db.select().from(items).where(and(eq(items.listId, listId), archived ? isNotNull(items.archivedAt) : isNull(items.archivedAt))).orderBy(items.createdAt).all();
}

export function addShoppingItem(ownerId: string, listId: string, input: unknown) {
  getShoppingList(ownerId, listId);
  const parsed = itemInput.parse(input);
  const date = now();
  const item = { id: randomUUID(), listId, name: parsed.name, category: parsed.category ?? null, quantity: parsed.quantity ?? null, completedAt: null, archivedAt: null, createdAt: date, updatedAt: date };
  db.insert(items).values(item).run();
  db.update(lists).set({ updatedAt: date }).where(eq(lists.id, listId)).run();
  announceList(listId);
  return item;
}

export function getShoppingItem(ownerId: string, listId: string, itemId: string) {
  getShoppingList(ownerId, listId);
  const item = db.select().from(items).where(and(eq(items.id, itemId), eq(items.listId, listId))).get();
  if (!item) throw new NotFoundError("Item not found");
  return item;
}

export function updateShoppingItem(ownerId: string, listId: string, itemId: string, input: unknown) {
  const current = getShoppingItem(ownerId, listId, itemId);
  const parsed = itemUpdate.parse(input);
  if (current.archivedAt) throw new ConflictError("Archived items cannot be edited");
  const date = now();
  db.update(items).set({
    ...(parsed.name !== undefined ? { name: parsed.name } : {}),
    ...(parsed.category !== undefined ? { category: parsed.category } : {}),
    ...(parsed.quantity !== undefined ? { quantity: parsed.quantity } : {}),
    ...(parsed.completed !== undefined ? { completedAt: parsed.completed ? current.completedAt ?? date : null } : {}),
    updatedAt: date,
  }).where(eq(items.id, itemId)).run();
  db.update(lists).set({ updatedAt: date }).where(eq(lists.id, listId)).run();
  announceList(listId);
  return getShoppingItem(ownerId, listId, itemId);
}

export function archiveShoppingItem(ownerId: string, listId: string, itemId: string) {
  const item = getShoppingItem(ownerId, listId, itemId);
  if (!item.completedAt) throw new ConflictError("Complete an item before archiving it");
  const date = now();
  db.update(items).set({ archivedAt: date, updatedAt: date }).where(eq(items.id, itemId)).run();
  announceList(listId);
  return getShoppingItem(ownerId, listId, itemId);
}

export function archiveCompletedItems(userId: string, listId: string) {
  getShoppingList(userId, listId);
  const date = now();
  const result = db.transaction((tx) => {
    const result = tx.update(items).set({ archivedAt: date, updatedAt: date })
      .where(and(eq(items.listId, listId), isNull(items.archivedAt), isNotNull(items.completedAt))).run();
    if (result.changes) tx.update(lists).set({ updatedAt: date }).where(eq(lists.id, listId)).run();
    return { archived: result.changes };
  });
  if (result.archived) announceList(listId);
  return result;
}

export function restoreShoppingItem(ownerId: string, listId: string, itemId: string) {
  getShoppingItem(ownerId, listId, itemId);
  db.update(items).set({ archivedAt: null, updatedAt: now() }).where(eq(items.id, itemId)).run();
  announceList(listId);
  return getShoppingItem(ownerId, listId, itemId);
}

export function deleteShoppingItem(ownerId: string, listId: string, itemId: string) {
  getShoppingItem(ownerId, listId, itemId);
  db.delete(items).where(eq(items.id, itemId)).run();
  db.update(lists).set({ updatedAt: now() }).where(eq(lists.id, listId)).run();
  announceList(listId);
}

export function deleteArchivedItems(ownerId: string, listId: string) {
  getShoppingList(ownerId, listId);
  const result = db.delete(items).where(and(eq(items.listId, listId), isNotNull(items.archivedAt))).run();
  if (result.changes) db.update(lists).set({ updatedAt: now() }).where(eq(lists.id, listId)).run();
  if (result.changes) announceList(listId);
  return { deleted: result.changes };
}
