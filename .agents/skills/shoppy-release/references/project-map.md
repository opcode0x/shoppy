# Shoppy project map

Read paths relative to the repository root. Discover current details from source/configuration rather than copying old release notes.

| Area | Source and invariants |
| --- | --- |
| API | `apps/api/src/app.ts` mounts REST, Better Auth, SSE, tRPC, and MCP. `service.ts` owns shopping authorization and transactions. `trpc/router.ts` adapts the same service. |
| Auth | `apps/api/src/auth.ts` configures email/password, API keys, native sessions, and optional MCP OAuth. HTTP signup is disabled in `app.ts`; `user:add` is the administrator account-creation path. |
| Database | `apps/api/src/db.ts` selects PostgreSQL when `DATABASE_URL` is set, otherwise SQLite. Better Auth migration runs separately; shopping tables/migrations run during startup. Check both upgrade paths when changing persistence. |
| Shared contracts | `packages/shared/src/index.ts` defines input validation and shopping types. Changes can affect REST, tRPC, MCP, native caches/queues, and the browser. |
| Web | `apps/web/src/app` contains Next.js routes and layout adapters; `features` contains product logic, `shared` contains reusable primitives, and `widgets` composes features. Browser writes require connectivity. |
| Native | `apps/mobile/src/features`, `src/lib`, and `src/shared` contain the Expo client, server/account-scoped sessions, offline queue, SSE/push hooks, analytics consent, and translations. |
| Server packaging | Root `Dockerfile` packages the API. `apps/web/Dockerfile` packages the standalone web app. Root `compose.yaml` and `deploy/web.compose.yaml` are portable local/self-hosting examples. |
| Operator settings | Production hosts, external networks, database credentials, signing files, EAS owner/project IDs, and private release records are provided separately. The public checkout does not identify a production target. |

## Verification commands

Run from the root unless shown otherwise. Check package scripts before invoking a command if they have changed.

```sh
npm ci
npm run typecheck
npm test
npm run build:web
npm run test:e2e -w @shoppy/web
```

The web browser suite needs a production build and Playwright's matching Chromium. It creates temporary users and an isolated SQLite database; screenshots go to ignored `dist/web-qa/`. Synthetic test passwords are not production credentials. Keep authentication rate limiting enabled; handle its retry response when testing rapid sign-ins.

For native JS/assets validation, run `npx expo export --platform ios` from `apps/mobile`. Select Android separately when it is in scope. Local exports are not TestFlight uploads or OTA publication.

Avoid concurrent commands that mutate the same output: web type generation, production builds, and tests serving that `.next` directory have dependencies. Independent unit tests or container builds can run separately. Do not repeat valid checks unless changed inputs or observed failures justify it.

## Operations boundaries

- Never point test fixtures, automatic migrations, or seeded accounts at production.
- Do not print `.env`, complete container environments, OAuth tokens, or signing material while diagnosing settings.
- Do not run `docker compose down -v`, restore a database, or recreate unrelated shared services as a routine release step.
- Verify public HTTP routing separately from authenticated browser functionality. Anonymous smoke checks do not prove a user's password works.
