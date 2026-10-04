import express, { type ErrorRequestHandler, type RequestHandler } from "express";
import { fromNodeHeaders, toNodeHandler } from "better-auth/node";
import { createMcpProtectedRequestHandler } from "@better-auth/mcp";
import { ZodError } from "zod";
import { auth, mcpOAuthEnabled, mcpResource } from "./auth.js";
import { subscribeToChanges } from "./events.js";
import { handleMcp } from "./mcp.js";
import { consentPage, signInPage } from "./oauth-pages.js";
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
app.get("/oauth/sign-in", signInPage);
app.get("/oauth/consent", consentPage);
app.all("/.well-known/oauth-protected-resource", toNodeHandler(auth));
app.all("/.well-known/oauth-protected-resource/mcp", toNodeHandler(auth));
app.all("/.well-known/oauth-authorization-server/api/auth", toNodeHandler(auth));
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
app.get("/api/lists", authenticate, route(async (req, res) => res.json(await listShoppingLists(userId(req)))));
app.post("/api/lists", authenticate, route(async (req, res) => res.status(201).json(await createShoppingList(userId(req), req.body))));
app.get("/api/invitations", authenticate, route(async (req, res) => res.json(await listInvitationsForUser(userId(req)))));
app.post("/api/invitations/:invitationId/accept", authenticate, route(async (req, res) => res.json(await acceptInvitation(userId(req), req.params.invitationId as string))));
app.post("/api/invitations/:invitationId/decline", authenticate, route(async (req, res) => { await declineInvitation(userId(req), req.params.invitationId as string); res.status(204).end(); }));
app.get("/api/lists/:listId", authenticate, route(async (req, res) => res.json(await getShoppingList(userId(req), req.params.listId as string))));
app.patch("/api/lists/:listId", authenticate, route(async (req, res) => res.json(await renameShoppingList(userId(req), req.params.listId as string, req.body))));
app.delete("/api/lists/:listId", authenticate, route(async (req, res) => { await deleteShoppingList(userId(req), req.params.listId as string); res.status(204).end(); }));
app.get("/api/lists/:listId/sharing", authenticate, route(async (req, res) => res.json(await listSharing(userId(req), req.params.listId as string))));
app.post("/api/lists/:listId/invitations", authenticate, route(async (req, res) => res.status(201).json(await inviteToList(userId(req), req.params.listId as string, req.body))));
app.delete("/api/lists/:listId/invitations/:invitationId", authenticate, route(async (req, res) => { await revokeInvitation(userId(req), req.params.listId as string, req.params.invitationId as string); res.status(204).end(); }));
app.post("/api/lists/:listId/leave", authenticate, route(async (req, res) => { await leaveList(userId(req), req.params.listId as string); res.status(204).end(); }));
app.delete("/api/lists/:listId/members/:memberId", authenticate, route(async (req, res) => { await removeMember(userId(req), req.params.listId as string, req.params.memberId as string); res.status(204).end(); }));
app.get("/api/lists/:listId/items", authenticate, route(async (req, res) => res.json(await listShoppingItems(userId(req), req.params.listId as string, req.query.archived === "true"))));
app.post("/api/lists/:listId/items", authenticate, route(async (req, res) => res.status(201).json(await addShoppingItem(userId(req), req.params.listId as string, req.body))));
app.post("/api/lists/:listId/items/archive-completed", authenticate, route(async (req, res) => res.json(await archiveCompletedItems(userId(req), req.params.listId as string))));
app.delete("/api/lists/:listId/items/archived", authenticate, route(async (req, res) => res.json(await deleteArchivedItems(userId(req), req.params.listId as string))));
app.get("/api/lists/:listId/items/:itemId", authenticate, route(async (req, res) => res.json(await getShoppingItem(userId(req), req.params.listId as string, req.params.itemId as string))));
app.patch("/api/lists/:listId/items/:itemId", authenticate, route(async (req, res) => res.json(await updateShoppingItem(userId(req), req.params.listId as string, req.params.itemId as string, req.body))));
app.delete("/api/lists/:listId/items/:itemId", authenticate, route(async (req, res) => { await deleteShoppingItem(userId(req), req.params.listId as string, req.params.itemId as string); res.status(204).end(); }));
app.post("/api/lists/:listId/items/:itemId/archive", authenticate, route(async (req, res) => res.json(await archiveShoppingItem(userId(req), req.params.listId as string, req.params.itemId as string))));
app.post("/api/lists/:listId/items/:itemId/restore", authenticate, route(async (req, res) => res.json(await restoreShoppingItem(userId(req), req.params.listId as string, req.params.itemId as string))));
app.post("/mcp", route(async (req, res) => {
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (typeof value === "string") headers.set(name, value);
    else if (Array.isArray(value)) value.forEach((entry) => headers.append(name, entry));
  }
  const request = new Request(new URL(req.originalUrl, mcpResource), {
    method: "POST", headers, body: JSON.stringify(req.body),
  });
  const bearerToken = /^Bearer (.+)$/i.exec(req.header("authorization") ?? "")?.[1];
  const apiKey = req.header("x-api-key") ?? (bearerToken?.startsWith("shoppy_") ? bearerToken : null);
  let response: Response;
  if (apiKey) {
    const verified = await auth.api.verifyApiKey({ body: { key: apiKey }, headers: fromNodeHeaders(req.headers) });
    response = verified.valid && verified.key?.referenceId
      ? await handleMcp(request, verified.key.referenceId)
      : Response.json({ error: "Invalid API token" }, { status: 401 });
  } else {
    const session = !bearerToken ? await auth.api.getSession({ headers: fromNodeHeaders(req.headers) }) : null;
    response = session ? await handleMcp(request, session.user.id) : !mcpOAuthEnabled
      ? Response.json({ error: "Sign in required" }, { status: 401 })
      : await createMcpProtectedRequestHandler(
      {
        issuer: new URL("/api/auth", mcpResource).href,
        audience: mcpResource,
        jwksUrl: new URL("/api/auth/jwks", mcpResource).href,
        requiredScopes: ["mcp:tools"],
      },
      (authorized, claims) => typeof claims.sub === "string"
        ? handleMcp(authorized, claims.sub)
        : Promise.resolve(Response.json({ error: "Missing subject" }, { status: 401 })),
    )(request);
  }
  res.status(response.status);
  response.headers.forEach((value, name) => res.setHeader(name, value));
  res.send(Buffer.from(await response.arrayBuffer()));
}));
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
