import express, { type ErrorRequestHandler, type RequestHandler } from "express";
import { fromNodeHeaders, toNodeHandler } from "better-auth/node";
import { ZodError } from "zod";
import { auth } from "./auth.js";
import { subscribeToChanges } from "./events.js";
import { handleMcp } from "./mcp.js";
import { acceptInvitation, addShoppingItem, archiveCompletedItems, archiveShoppingItem, ConflictError, createShoppingList, declineInvitation, deleteArchivedItems, deleteShoppingItem, deleteShoppingList, ForbiddenError, getShoppingItem, getShoppingList, inviteToList, leaveList, listInvitationsForUser, listSharing, listShoppingItems, listShoppingLists, NotFoundError, removeMember, renameShoppingList, restoreShoppingItem, revokeInvitation, updateShoppingItem } from "./service.js";

type AuthRequest = express.Request & { userId?: string };
const authenticate: RequestHandler = async (req: AuthRequest, res, next) => {
  try {
    const bearerToken = /^Bearer (.+)$/i.exec(req.header("authorization") ?? "")?.[1];
    const apiKey = req.header("x-api-key") ?? (bearerToken?.startsWith("shoppy_") ? bearerToken : null);
    if (apiKey) {
      const result = await auth.api.verifyApiKey({ body: { key: apiKey }, headers: fromNodeHeaders(req.headers) });
      if (!result.valid || !result.key?.referenceId) { res.status(401).json({ error: "Invalid API token" }); return; }
      req.userId = result.key.referenceId;
      next();
      return;
    }
    const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
    if (!session) { res.status(401).json({ error: "Sign in required" }); return; }
    req.userId = session.user.id;
    next();
  } catch (error) { next(error); }
};
const userId = (req: express.Request) => (req as AuthRequest).userId!;
const route = (fn: (req: express.Request, res: express.Response) => unknown): RequestHandler => (req, res, next) => {
  Promise.resolve().then(() => fn(req, res)).catch(next);
};

export const app = express();
app.disable("x-powered-by");
app.get("/health", (_req, res) => res.json({ ok: true }));
app.all("/api/auth/sign-up/*splat", (_req, res) => res.status(403).json({ error: "Accounts are created by the server administrator" }));
app.all("/api/auth/*splat", toNodeHandler(auth));
app.use(express.json());
app.get("/api/events", authenticate, (req, res) => {
  res.status(200).set({
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    "Connection": "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders();
  res.write(": connected\n\n");
  const unsubscribe = subscribeToChanges(userId(req), (change) => {
    res.write(`data: ${JSON.stringify(change)}\n\n`);
  });
  const heartbeat = setInterval(() => res.write(": keepalive\n\n"), 20_000);
  // Rotate connections so mobile XMLHttpRequest does not retain an unbounded response body.
  const rotate = setTimeout(() => res.end(), 5 * 60_000);
  res.on("close", () => { clearInterval(heartbeat); clearTimeout(rotate); unsubscribe(); });
});
app.get("/api/lists", authenticate, route((req, res) => res.json(listShoppingLists(userId(req)))));
app.post("/api/lists", authenticate, route((req, res) => res.status(201).json(createShoppingList(userId(req), req.body))));
app.get("/api/invitations", authenticate, route((req, res) => res.json(listInvitationsForUser(userId(req)))));
app.post("/api/invitations/:invitationId/accept", authenticate, route((req, res) => res.json(acceptInvitation(userId(req), req.params.invitationId as string))));
app.post("/api/invitations/:invitationId/decline", authenticate, route((req, res) => { declineInvitation(userId(req), req.params.invitationId as string); res.status(204).end(); }));
app.get("/api/lists/:listId", authenticate, route((req, res) => res.json(getShoppingList(userId(req), req.params.listId as string))));
app.patch("/api/lists/:listId", authenticate, route((req, res) => res.json(renameShoppingList(userId(req), req.params.listId as string, req.body))));
app.delete("/api/lists/:listId", authenticate, route((req, res) => { deleteShoppingList(userId(req), req.params.listId as string); res.status(204).end(); }));
app.get("/api/lists/:listId/sharing", authenticate, route((req, res) => res.json(listSharing(userId(req), req.params.listId as string))));
app.post("/api/lists/:listId/invitations", authenticate, route((req, res) => res.status(201).json(inviteToList(userId(req), req.params.listId as string, req.body))));
app.delete("/api/lists/:listId/invitations/:invitationId", authenticate, route((req, res) => { revokeInvitation(userId(req), req.params.listId as string, req.params.invitationId as string); res.status(204).end(); }));
app.post("/api/lists/:listId/leave", authenticate, route((req, res) => { leaveList(userId(req), req.params.listId as string); res.status(204).end(); }));
app.delete("/api/lists/:listId/members/:memberId", authenticate, route((req, res) => { removeMember(userId(req), req.params.listId as string, req.params.memberId as string); res.status(204).end(); }));
app.get("/api/lists/:listId/items", authenticate, route((req, res) => res.json(listShoppingItems(userId(req), req.params.listId as string, req.query.archived === "true"))));
app.post("/api/lists/:listId/items", authenticate, route((req, res) => res.status(201).json(addShoppingItem(userId(req), req.params.listId as string, req.body))));
app.post("/api/lists/:listId/items/archive-completed", authenticate, route((req, res) => res.json(archiveCompletedItems(userId(req), req.params.listId as string))));
app.delete("/api/lists/:listId/items/archived", authenticate, route((req, res) => res.json(deleteArchivedItems(userId(req), req.params.listId as string))));
app.get("/api/lists/:listId/items/:itemId", authenticate, route((req, res) => res.json(getShoppingItem(userId(req), req.params.listId as string, req.params.itemId as string))));
app.patch("/api/lists/:listId/items/:itemId", authenticate, route((req, res) => res.json(updateShoppingItem(userId(req), req.params.listId as string, req.params.itemId as string, req.body))));
app.delete("/api/lists/:listId/items/:itemId", authenticate, route((req, res) => { deleteShoppingItem(userId(req), req.params.listId as string, req.params.itemId as string); res.status(204).end(); }));
app.post("/api/lists/:listId/items/:itemId/archive", authenticate, route((req, res) => res.json(archiveShoppingItem(userId(req), req.params.listId as string, req.params.itemId as string))));
app.post("/api/lists/:listId/items/:itemId/restore", authenticate, route((req, res) => res.json(restoreShoppingItem(userId(req), req.params.listId as string, req.params.itemId as string))));
app.post("/mcp", authenticate, route(async (req, res) => handleMcp(req, res, userId(req))));
app.get("/mcp", (_req, res) => res.status(405).set("Allow", "POST").end());
app.delete("/mcp", (_req, res) => res.status(405).set("Allow", "POST").end());

const errors: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
  if (error instanceof ZodError) { res.status(400).json({ error: "Invalid input", details: error.flatten() }); return; }
  if (error instanceof NotFoundError) { res.status(404).json({ error: error.message }); return; }
  if (error instanceof ConflictError) { res.status(409).json({ error: error.message }); return; }
  if (error instanceof ForbiddenError) { res.status(403).json({ error: error.message }); return; }
  console.error(error);
  res.status(500).json({ error: "Internal server error" });
};
app.use(errors);
