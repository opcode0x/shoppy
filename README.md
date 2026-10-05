# Shoppy

A self-hosted shopping list app with an iOS-first Expo client, REST API, and MCP endpoint. The API and MCP tools use the same database-backed service. Better Auth handles email/password accounts and sessions; list owners can invite other accounts to shop together.

## Try it in Expo Go

The development server can be opened over Wi-Fi or Tailscale:

1. Install Expo Go (SDK 57 compatible).
2. On the same Wi-Fi network, open `exp://<your-lan-ip>:8082`. When away from home, connect the iPhone to the same tailnet and open `exp://<your-tailscale-ip>:8082`.
3. Ask the server administrator to create your account with the CLI below. On first launch, enter your server address; the field starts empty. Use your public HTTPS host or a LAN/Tailscale address such as `http://192.168.1.10:3333`. Then sign in, create a list, and add items. The app checks the server's `/health` endpoint and remembers the selected host. HTTPS works for remote hosts; HTTP is accepted for private LAN, Tailscale, and `.local` hosts. Sign-in sessions are stored separately for each host.

The Expo server and API must be running. These test URLs are tied to this machine's current network addresses and development session. Expo Router uses a native navigation stack. The Lists screen opens Account from its header, leaving the bottom of the screen clear for the list itself.

On a shopping list, open the three-dot menu for **Archived items** or **Archive completed**. The archived screen has its own back navigation and does not show shopping progress. Account, People, and list screens use matching solid back controls. The app icon and launch mark live in `apps/mobile/assets/`; regenerate their sized PNGs from `assets/source/` with `npm run assets:build -w @shoppy/mobile`. The native splash appearance needs an installable iOS build to verify; Expo Go displays its own launch experience.

After signing in, the app saves lists and items on the device for use when the server cannot be reached. Adding, editing, completing, archiving, restoring, and deleting items are queued locally and replayed in order when the connection returns. A banner shows pending changes and any sync error; tap it to retry or discard a rejected change. List creation, list settings, invitations, and account management still need the server. Signing out removes saved lists and discards pending changes after confirmation. Saved data is kept separately for each server and account.

## Optional product analytics

Shoppy uses Aptabase for a small set of anonymous product events. Set `EXPO_PUBLIC_APTABASE_KEY` in `apps/mobile/.env` for [Aptabase Cloud](https://aptabase.com/) (`A-EU-` or `A-US-` key). For a [self-hosted Aptabase instance](https://github.com/aptabase/self-hosting), also set `EXPO_PUBLIC_APTABASE_HOST` to its URL (`A-SH-` key). Cloud keys select their region automatically. Each person must then turn analytics on under **Account → Privacy**. Shoppy sends event names only and does not send account IDs, email addresses, list names, or item details. Without a configured key or consent, analytics code makes no network requests. The Aptabase React Native SDK is [open source](https://github.com/aptabase/aptabase-react-native).

## Run it yourself

Requires Node.js 22+ and an iPhone with Expo Go. From the repo root:

```sh
npm install
cp apps/api/.env.example apps/api/.env
```

Set a random 32+ character `BETTER_AUTH_SECRET` in `apps/api/.env`. Set `BETTER_AUTH_URL` to the primary API URL. Add LAN, Tailscale, and public HTTPS API URLs to `BETTER_AUTH_TRUSTED_ORIGINS`; Better Auth accepts requests on those hosts. The app asks for a server address on first launch, then stores that choice on the device. The API binds to `HOST=0.0.0.0` so direct LAN and Tailscale access still works.

SQLite is the default and stores data at `DATABASE_PATH`. To use PostgreSQL, create an empty database and set `DATABASE_URL` in `apps/api/.env`; when set, it takes precedence over SQLite. Run the same migration and startup commands below. Better Auth creates its auth tables during `db:migrate`, and Shoppy creates its shopping tables on startup. Switching an existing server from SQLite to PostgreSQL does not copy existing accounts, sessions, lists, or items; migrate that data separately before pointing clients at the PostgreSQL server. Keep the PostgreSQL database backed up using your normal Postgres backup tooling.

```sh
npm run db:migrate -w @shoppy/api
npm run dev:api
```

Create accounts on the API host, using the same `.env` and database as the server:

```sh
npm run user:add -w @shoppy/api -- --name "Shopper" --email shopper@example.com
```

The CLI prompts for the password without showing it. For automation, pass `--password-stdin` and pipe the password through standard input; never put passwords in command arguments. Existing accounts continue to sign in normally. Public HTTP signup is disabled. To invite a collaborator, create their account with this command and then invite their email from the app.

### Docker with PostgreSQL

The Compose setup runs the API and PostgreSQL. The API serves HTTP on port 3000, and PostgreSQL is available only within the Compose network. From the repo root:

```sh
cp deploy/docker.env.example deploy/docker.env
# Edit deploy/docker.env: set independent random values for POSTGRES_PASSWORD and BETTER_AUTH_SECRET.
docker compose --env-file deploy/docker.env up --build -d
curl http://localhost:3000/health
```

Use a URL-safe PostgreSQL password (for example, `openssl rand -hex 24`), since Compose inserts it into `DATABASE_URL`. Set `BETTER_AUTH_URL` and `BETTER_AUTH_TRUSTED_ORIGINS` to the address clients will use. The API runs the Better Auth migration before starting; PostgreSQL data persists in the `postgres_data` volume. Back up that volume. To create an account:

```sh
docker compose --env-file deploy/docker.env exec api npm run user:add -- --name "Shopper" --email shopper@example.com
```

The Docker setup starts with an empty PostgreSQL database. If you already use SQLite, migrate its data before directing existing clients to this server.

In another terminal:

```sh
npm run start -w @shoppy/mobile -- --host lan --port 8082
```

Open `exp://<your-lan-ip>:8082` or `exp://<your-tailscale-ip>:8082` in Expo Go.

## API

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

Item creation accepts `name`, optional `category`, and optional `description`. Item updates also accept `completed`. Archived items are excluded from the active view. Owners can rename a list and choose its icon from **List options → List settings**, or invite someone from **People & sharing**. Owners can share a link from the same screen. A recipient opens the link, signs in to the same server, reviews the invitation, and taps **Join list**. Anyone with the link and an account on that server can join until the owner turns the link off; turning it off does not remove existing collaborators. Email invitations still appear on the recipient's Lists screen after an administrator creates their account and they sign in with that email; no email is sent. Once accepted, both people can edit items. Only the owner can change list settings, delete the list, invite people, or remove collaborators. Collaborators can leave. Lists and items are hidden from everyone else.

The iOS app keeps one authenticated SSE connection open while it is in the foreground. A successful list or item change sends a small `{ "listId": "..." }` notification to the owner and collaborators, prompting the app to refresh the affected data. REST and MCP changes both trigger notifications. The app reconnects after interruptions and uses a 60-second refresh as a fallback. The event stream works through the same LAN, Tailscale, or public API address used for sign-in.

The MCP Streamable HTTP endpoint is `POST /mcp`. It exposes matching tools for lists and items. In the iOS app, open **Account → API Tokens** to create, rename, or revoke a personal token. Copy the token when it is created; its full value is shown only once. Send it as `Authorization: Bearer shoppy_…` or `x-api-key: shoppy_…` to the REST API or MCP endpoint. Tokens expire after the selected 30, 90, or 365 days. Existing sign-in sessions and session bearer tokens continue to work. The endpoint requires authentication even for `tools/list`.

For batch changes, MCP clients can call `add_items` with `{ "listId": "…", "items": [{ "name": "Milk" }, { "name": "Bread", "category": "Bakery" }] }`, or `archive_items` and `delete_items` with `{ "listId": "…", "itemIds": ["…", "…"] }`. The REST equivalents are `POST /api/lists/:listId/items/batch`, `POST /api/lists/:listId/items/batch/archive`, and `POST /api/lists/:listId/items/batch/delete`; tRPC exposes `addItems`, `archiveItems`, and `deleteItems`. Each call accepts 1–100 items, validates the whole batch, and applies it atomically. Archive requires every selected item to be completed and active.

For a Gemini mobile skill and the separate live MCP connection requirements, see [Gemini setup](docs/gemini.md).

For ChatGPT account linking and mobile plugin setup, see [ChatGPT setup](docs/chatgpt.md).

For public access, route your HTTPS hostname to the API with the reverse proxy or tunnel of your choice. The public host must forward the REST API, Better Auth routes, tRPC endpoint, and `/mcp`; shopping data still requires a Shoppy login.

## Checks

```sh
npm run typecheck
npm test
cd apps/mobile && npx expo export --platform ios
```

The API uses SQLite in `apps/api/data/` by default. With `DATABASE_URL`, it uses PostgreSQL instead.
