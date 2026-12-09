import express, { type ErrorRequestHandler, type RequestHandler } from "express";
import { fileURLToPath } from "node:url";
import { fromNodeHeaders, toNodeHandler } from "better-auth/node";
import { createMcpProtectedRequestHandler } from "@better-auth/mcp";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { ZodError } from "zod";
import { auth, mcpOAuthEnabled, mcpResource } from "./auth.js";
import { subscribeToChanges } from "./events.js";
import { registerPushToken, unregisterPushToken } from "./push.js";
import { handleMcp } from "./mcp.js";
import { appRouter } from "./trpc/router.js";
import { consentPage, signInPage } from "./oauth-pages.js";
import { acceptInvitation, acceptShareLink, addShoppingItem, addShoppingItems, archiveCompletedItems, archiveShoppingItem, archiveShoppingItems, ConflictError, createShareLink, createShoppingList, declineInvitation, deleteArchivedItems, deleteShoppingItem, deleteShoppingItems, deleteShoppingList, ForbiddenError, getShareLinkInvitation, getShoppingItem, getShoppingList, inviteToList, leaveList, listInvitationsForUser, listSharing, listShoppingItems, listShoppingLists, NotFoundError, removeMember, renameShoppingList, restoreShoppingItem, revokeInvitation, revokeShareLink, updateShoppingItem } from "./service.js";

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
app.use((req, res, next) => {
  if (req.path.startsWith("/api/auth/oauth2/") || req.path.startsWith("/oauth/")) {
    res.on("finish", () => console.info(`OAuth ${req.method} ${req.path} ${res.statusCode}`));
  }
  next();
});
app.get("/health", (_req, res) => res.json({ ok: true }));
app.get("/invite/:token", (req, res) => {
  const token = req.params.token as string;
  if (!/^[0-9a-f]{64}$/.test(token)) { res.status(404).end(); return; }
  res.set({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" });
  res.type("html").send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Join a Shoppy list</title><style>body{font-family:system-ui,-apple-system,sans-serif;max-width:420px;margin:18vh auto;padding:0 24px;color:#18382d}h1{font-size:2rem}p{line-height:1.5}a{display:inline-block;background:#174c3a;color:white;padding:14px 24px;border-radius:12px;text-decoration:none;font-weight:700}</style></head><body><h1>Join a Shoppy list</h1><p>Open Shoppy to review this invitation. You'll need an account on this server to join.</p><a id="open" href="#">Open in Shoppy</a><script>document.getElementById("open").href="shoppy:///invite/${token}?server="+encodeURIComponent(location.origin)</script></body></html>`);
});
app.get("/mcp-icon.png", (_req, res) => res.sendFile(fileURLToPath(new URL("../assets/shoppy-icon.png", import.meta.url))));
app.get("/oauth/sign-in", signInPage);
app.get("/oauth/consent", consentPage);
app.all("/.well-known/oauth-protected-resource", toNodeHandler(auth));
app.all("/.well-known/oauth-protected-resource/mcp", toNodeHandler(auth));
app.all("/.well-known/oauth-authorization-server/api/auth", toNodeHandler(auth));
app.all("/api/auth/sign-up/*splat", (_req, res) => res.status(403).json({ error: "Accounts are created by the server administrator" }));
app.all("/api/auth/*splat", toNodeHandler(auth));
app.use(express.json());
app.put("/api/push-token", authenticate, route(async (req, res) => {
  if (typeof req.body?.token !== "string") { res.status(400).json({ error: "Push token required" }); return; }
  try { await registerPushToken(userId(req), req.body.token); }
  catch { res.status(400).json({ error: "Invalid push token" }); return; }
  res.status(204).end();
}));
app.delete("/api/push-token", authenticate, route(async (req, res) => {
  if (typeof req.body?.token !== "string") { res.status(400).json({ error: "Push token required" }); return; }
  await unregisterPushToken(userId(req), req.body.token);
  res.status(204).end();
}));
app.use("/trpc", authenticate, createExpressMiddleware({ router: appRouter, createContext: ({ req }) => ({ userId: userId(req) }) }));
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
app.post("/api/lists/:listId/share-link", authenticate, route(async (req, res) => res.status(201).json(await createShareLink(userId(req), req.params.listId as string))));
app.delete("/api/lists/:listId/share-link", authenticate, route(async (req, res) => { await revokeShareLink(userId(req), req.params.listId as string); res.status(204).end(); }));
app.get("/api/share-links/:token", authenticate, route(async (req, res) => res.json(await getShareLinkInvitation(userId(req), req.params.token as string))));
app.post("/api/share-links/:token/accept", authenticate, route(async (req, res) => res.json(await acceptShareLink(userId(req), req.params.token as string))));
app.post("/api/lists/:listId/invitations", authenticate, route(async (req, res) => res.status(201).json(await inviteToList(userId(req), req.params.listId as string, req.body))));
app.delete("/api/lists/:listId/invitations/:invitationId", authenticate, route(async (req, res) => { await revokeInvitation(userId(req), req.params.listId as string, req.params.invitationId as string); res.status(204).end(); }));
app.post("/api/lists/:listId/leave", authenticate, route(async (req, res) => { await leaveList(userId(req), req.params.listId as string); res.status(204).end(); }));
app.delete("/api/lists/:listId/members/:memberId", authenticate, route(async (req, res) => { await removeMember(userId(req), req.params.listId as string, req.params.memberId as string); res.status(204).end(); }));
app.get("/api/lists/:listId/items", authenticate, route(async (req, res) => res.json(await listShoppingItems(userId(req), req.params.listId as string, req.query.archived === "true"))));
app.post("/api/lists/:listId/items", authenticate, route(async (req, res) => res.status(201).json(await addShoppingItem(userId(req), req.params.listId as string, req.body))));
app.post("/api/lists/:listId/items/batch", authenticate, route(async (req, res) => res.status(201).json(await addShoppingItems(userId(req), req.params.listId as string, req.body))));
app.post("/api/lists/:listId/items/batch/archive", authenticate, route(async (req, res) => res.json(await archiveShoppingItems(userId(req), req.params.listId as string, req.body))));
app.post("/api/lists/:listId/items/batch/delete", authenticate, route(async (req, res) => res.json(await deleteShoppingItems(userId(req), req.params.listId as string, req.body))));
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
