import { initTRPC, TRPCError } from "@trpc/server";
import { z } from "zod";
import { batchItemIdsInput, batchItemsInput, itemInput, itemUpdate, listInput, listInviteInput, listUpdate } from "@shoppy/shared";
import {
  acceptInvitation, acceptShareLink, addShoppingItem, addShoppingItems, archiveCompletedItems, archiveShoppingItem, archiveShoppingItems, ConflictError, createShareLink,
  createShoppingList, declineInvitation, deleteArchivedItems, deleteShoppingItem, deleteShoppingItems,
  deleteShoppingList, ForbiddenError, getShareLinkInvitation, getShoppingItem, getShoppingList, inviteToList,
  leaveList, listInvitationsForUser, listSharing, listShoppingItems, listShoppingLists,
  NotFoundError, removeMember, renameShoppingList, restoreShoppingItem, revokeInvitation, revokeShareLink,
  updateShoppingItem,
} from "../service.js";

export type TrpcContext = { userId: string };
const t = initTRPC.context<TrpcContext>().create();
const protectedProcedure = t.procedure.use(({ ctx, next }) => {
  if (!ctx.userId) throw new TRPCError({ code: "UNAUTHORIZED" });
  return next({ ctx });
});
const id = z.string().min(1).max(200);
const inputWithList = <T extends z.ZodTypeAny>(schema: T) => z.object({ listId: id, input: schema });

async function callService<T>(operation: () => Promise<T>): Promise<T> {
  try { return await operation(); }
  catch (error) {
    if (error instanceof NotFoundError) throw new TRPCError({ code: "NOT_FOUND", message: error.message, cause: error });
    if (error instanceof ForbiddenError) throw new TRPCError({ code: "FORBIDDEN", message: error.message, cause: error });
    if (error instanceof ConflictError) throw new TRPCError({ code: "CONFLICT", message: error.message, cause: error });
    throw error;
  }
}

export const appRouter = t.router({
  lists: protectedProcedure.query(({ ctx }) => listShoppingLists(ctx.userId)),
  createList: protectedProcedure.input(listInput).mutation(({ ctx, input }) => callService(() => createShoppingList(ctx.userId, input))),
  updateList: protectedProcedure.input(z.object({ listId: id, input: listUpdate })).mutation(({ ctx, input }) => callService(() => renameShoppingList(ctx.userId, input.listId, input.input))),
  deleteList: protectedProcedure.input(z.object({ listId: id })).mutation(({ ctx, input }) => callService(() => deleteShoppingList(ctx.userId, input.listId))),
  invitations: protectedProcedure.query(({ ctx }) => listInvitationsForUser(ctx.userId)),
  acceptInvitation: protectedProcedure.input(z.object({ invitationId: id })).mutation(({ ctx, input }) => callService(() => acceptInvitation(ctx.userId, input.invitationId))),
  declineInvitation: protectedProcedure.input(z.object({ invitationId: id })).mutation(({ ctx, input }) => callService(() => declineInvitation(ctx.userId, input.invitationId))),
  sharing: protectedProcedure.input(z.object({ listId: id })).query(({ ctx, input }) => callService(() => listSharing(ctx.userId, input.listId))),
  createShareLink: protectedProcedure.input(z.object({ listId: id })).mutation(({ ctx, input }) => callService(() => createShareLink(ctx.userId, input.listId))),
  revokeShareLink: protectedProcedure.input(z.object({ listId: id })).mutation(({ ctx, input }) => callService(() => revokeShareLink(ctx.userId, input.listId))),
  shareLinkInvitation: protectedProcedure.input(z.object({ token: z.string().regex(/^[0-9a-f]{64}$/) })).query(({ ctx, input }) => callService(() => getShareLinkInvitation(ctx.userId, input.token))),
  acceptShareLink: protectedProcedure.input(z.object({ token: z.string().regex(/^[0-9a-f]{64}$/) })).mutation(({ ctx, input }) => callService(() => acceptShareLink(ctx.userId, input.token))),
  invite: protectedProcedure.input(z.object({ listId: id, input: listInviteInput })).mutation(({ ctx, input }) => callService(() => inviteToList(ctx.userId, input.listId, input.input))),
  revokeInvitation: protectedProcedure.input(z.object({ listId: id, invitationId: id })).mutation(({ ctx, input }) => callService(() => revokeInvitation(ctx.userId, input.listId, input.invitationId))),
  removeMember: protectedProcedure.input(z.object({ listId: id, memberId: id })).mutation(({ ctx, input }) => callService(() => removeMember(ctx.userId, input.listId, input.memberId))),
  leaveList: protectedProcedure.input(z.object({ listId: id })).mutation(({ ctx, input }) => callService(() => leaveList(ctx.userId, input.listId))),
  items: protectedProcedure.input(z.object({ listId: id, archived: z.boolean().optional() })).query(({ ctx, input }) => callService(() => listShoppingItems(ctx.userId, input.listId, input.archived))),
  addItem: protectedProcedure.input(z.object({ listId: id, input: itemInput })).mutation(({ ctx, input }) => callService(() => addShoppingItem(ctx.userId, input.listId, input.input))),
  addItems: protectedProcedure.input(z.object({ listId: id, input: batchItemsInput })).mutation(({ ctx, input }) => callService(() => addShoppingItems(ctx.userId, input.listId, input.input))),
  getItem: protectedProcedure.input(z.object({ listId: id, itemId: id })).query(({ ctx, input }) => callService(() => getShoppingItem(ctx.userId, input.listId, input.itemId))),
  updateItem: protectedProcedure.input(z.object({ listId: id, itemId: id, input: itemUpdate })).mutation(({ ctx, input }) => callService(() => updateShoppingItem(ctx.userId, input.listId, input.itemId, input.input))),
  deleteItem: protectedProcedure.input(z.object({ listId: id, itemId: id })).mutation(({ ctx, input }) => callService(() => deleteShoppingItem(ctx.userId, input.listId, input.itemId))),
  deleteItems: protectedProcedure.input(z.object({ listId: id, input: batchItemIdsInput })).mutation(({ ctx, input }) => callService(() => deleteShoppingItems(ctx.userId, input.listId, input.input))),
  archiveItem: protectedProcedure.input(z.object({ listId: id, itemId: id })).mutation(({ ctx, input }) => callService(() => archiveShoppingItem(ctx.userId, input.listId, input.itemId))),
  archiveItems: protectedProcedure.input(z.object({ listId: id, input: batchItemIdsInput })).mutation(({ ctx, input }) => callService(() => archiveShoppingItems(ctx.userId, input.listId, input.input))),
  archiveCompleted: protectedProcedure.input(z.object({ listId: id })).mutation(({ ctx, input }) => callService(() => archiveCompletedItems(ctx.userId, input.listId))),
  restoreItem: protectedProcedure.input(z.object({ listId: id, itemId: id })).mutation(({ ctx, input }) => callService(() => restoreShoppingItem(ctx.userId, input.listId, input.itemId))),
  deleteArchived: protectedProcedure.input(z.object({ listId: id })).mutation(({ ctx, input }) => callService(() => deleteArchivedItems(ctx.userId, input.listId))),
});

export type AppRouter = typeof appRouter;
