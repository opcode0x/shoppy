# Architecture

Shoppy is an npm monorepo. The API is the source of truth for accounts, shopping data, permissions, and collaboration. The web and native apps share validation/types, not database access.

```text
apps/
  api/src/                 Express routes, auth, service layer, persistence, MCP
  mobile/src/              Expo client, native features, offline queue, translations
  web/src/
    app/                   Next.js route adapters, layouts, metadata, API proxy
    features/
      auth/                Sign-in and authentication client
      shopping-lists/      List collection, items, editing, quick add, archives
      sharing/             People, invitations, share-link acceptance
      account/             Account details, API tokens, password changes
    widgets/               Cross-feature composition such as app navigation
    shared/
      api/                 Generic browser request client
      lib/                 Framework-independent helpers
      providers/           Query client setup
      ui/                  shadcn/ui primitives and reusable UI adapters
packages/shared/src/       Zod input schemas and transport-neutral types
```

## Web dependency direction

Routes compose exported feature screens and widgets. A feature owns its business-specific components and helpers; its `index.ts` is the entry point for consumers outside that feature. Internal files use relative imports rather than importing their own barrel.

Features can use the authentication feature's public client, shared contracts, and shared primitives. Widgets may compose multiple features. Shared modules must not import features, widgets, or route components. Next.js-specific request handlers remain in `app`; shared API tests can exercise them as a verification boundary.

`apps/web/components.json` configures shadcn/ui to generate components into `shared/ui` and utilities into `shared/lib`. Adapt their styles through the common tokens instead of adding a competing component system. Product wrappers preserve Shoppy's pending-state, dirty-form, and error-feedback behavior.

## API boundary

REST, tRPC, and MCP adapt the same service layer. Permissions are enforced on the server for every account/list operation. Shared schemas validate names, quantities, descriptions, URLs, and batch input; TypeScript types alone are not authorization or runtime validation.

The API uses SQLite by default and PostgreSQL when configured. Better Auth migrations and shopping-table initialization are separate startup responsibilities. Test upgrades from an existing database, not only creation of a fresh one.

## State and offline behavior

The web app uses TanStack Query, same-origin session cookies, and one authenticated SSE stream per account. Optimistic changes need rollback and must preserve concurrent edits and drafts. Browser writes require connectivity.

The native app keeps selected-server/account-scoped sessions, cached data, and an item-change queue. Reconnecting replays queued changes in order. Server/account changes and sign-out must not leak cached data or pending operations into another identity.

## Verification

Root TypeScript/tests cover workspace contracts and service behavior. The web production/browser suite runs against disposable accounts and SQLite data. Native/device capabilities require separate exports and, where relevant, real-device checks. See [CONTRIBUTING.md](../CONTRIBUTING.md).
