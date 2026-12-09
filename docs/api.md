# API and integrations

Better Auth is mounted at `/api/auth/*` for sign-in and sessions. Public `/api/auth/sign-up/*` requests return 403; only the local `user:add` command creates accounts. The mobile app uses typed tRPC operations at `/trpc/*`; REST remains available for integrations and both transports call the same shopping service layer.

Authenticated REST routes:

| Method | Path | Action |
| --- | --- | --- |
| GET | `/api/events` | Authenticated live change stream (SSE) |
| GET, POST | `/api/lists` | List and create lists |
| GET | `/api/invitations` | Invitations waiting for the signed-in user |
| POST | `/api/invitations/:invitationId/accept`, `/decline` | Join or decline a shared list |
| GET, PATCH, DELETE | `/api/lists/:listId` | Read, rename, change icon, or delete a list |
| GET | `/api/lists/:listId/sharing` | Owner, members, and pending invitations |
| POST, DELETE | `/api/lists/:listId/share-link` | Owner creates or turns off a share link |
| GET, POST | `/api/share-links/:token`, `/api/share-links/:token/accept` | Preview or accept a link while signed in |
| POST | `/api/lists/:listId/invitations` | Owner invites by email |
| DELETE | `/api/lists/:listId/invitations/:invitationId` | Owner cancels an invitation |
| DELETE | `/api/lists/:listId/members/:memberId` | Owner removes a collaborator |
| POST | `/api/lists/:listId/leave` | Collaborator leaves a list |
| GET, POST | `/api/lists/:listId/items` | List or add items (`?archived=true` for history) |
| GET, PATCH, DELETE | `/api/lists/:listId/items/:itemId` | Read, edit, complete, or remove an item |
| POST | `/api/lists/:listId/items/:itemId/archive` | Archive a completed item |
| POST | `/api/lists/:listId/items/archive-completed` | Archive every completed active item |
| POST | `/api/lists/:listId/items/:itemId/restore` | Restore an archived item |
| DELETE | `/api/lists/:listId/items/archived` | Remove all archived items in a list |

Item creation accepts `name`, optional `category`, `description`, `quantity`, and `productUrl`. Item updates also accept `completed`. Archived items are excluded from the active view. Owners can rename a list and choose its icon from **List options → List settings**, or invite someone from **People & sharing**. Owners can share a link from the same screen. A recipient opens the link, signs in to the same server, reviews the invitation, and taps **Join list**. Anyone with the link and an account on that server can join until the owner turns the link off; turning it off does not remove existing collaborators. Email invitations still appear on the recipient's Lists screen after an administrator creates their account and they sign in with that email; no email is sent. Once accepted, both people can edit items. Only the owner can change list settings, delete the list, invite people, or remove collaborators. Collaborators can leave. Lists and items are hidden from everyone else.

The iOS app keeps one authenticated SSE connection open while it is in the foreground. A successful list or item change sends a small `{ "listId": "..." }` notification to the owner and collaborators, prompting the app to refresh the affected data. REST and MCP changes both trigger notifications. The app reconnects after interruptions and uses a 60-second refresh as a fallback. The event stream works through the same LAN, Tailscale, or public API address used for sign-in.

Phone push notifications use Expo Push Service. A signed-in app requests notification permission and registers its device with its selected server. Existing account holders receive an invitation push when someone invites them by email. Shared list additions and removals are grouped for 15 minutes, with at most one item push per list per hour; the person making the change is excluded. Item edits, completion, and archiving do not trigger push. Pushes open the affected list, or the Lists screen for invitations. The API stores pending pushes and checks Expo delivery receipts. Push requires a physical device, a development or release build, and configured APNs/FCM credentials for the Expo project; Expo Go cannot receive remote push notifications.

The MCP Streamable HTTP endpoint is `POST /mcp`. It exposes matching tools for lists and items. In the iOS app, open **Account → API Tokens** to create, rename, or revoke a personal token. Copy the token when it is created; its full value is shown only once. Send it as `Authorization: Bearer shoppy_…` or `x-api-key: shoppy_…` to the REST API or MCP endpoint. Tokens expire after the selected 30, 90, or 365 days. Existing sign-in sessions and session bearer tokens continue to work. The endpoint requires authentication even for `tools/list`.

For batch changes, MCP clients can call `add_items` with `{ "listId": "…", "items": [{ "name": "Milk" }, { "name": "Bread", "category": "Bakery" }] }`, or `archive_items` and `delete_items` with `{ "listId": "…", "itemIds": ["…", "…"] }`. The REST equivalents are `POST /api/lists/:listId/items/batch`, `POST /api/lists/:listId/items/batch/archive`, and `POST /api/lists/:listId/items/batch/delete`; tRPC exposes `addItems`, `archiveItems`, and `deleteItems`. Each call accepts 1–100 items, validates the whole batch, and applies it atomically. Archive requires every selected item to be completed and active.

For a Gemini mobile skill and the separate live MCP connection requirements, see [Gemini setup](gemini.md).

For ChatGPT account linking and mobile plugin setup, see [ChatGPT setup](chatgpt.md).

For public access, route your HTTPS hostname to the API with the reverse proxy or tunnel of your choice. The public host must forward the REST API, Better Auth routes, tRPC endpoint, and `/mcp`; shopping data still requires a Shoppy login.
