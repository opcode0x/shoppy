---
name: shoppy-deploy
description: Deploy or roll back a specifically approved Shoppy server artifact and verify its web/API routes. Use for actual server rollouts, not release preparation or mobile store submission.
---

# Deploy an approved Shoppy artifact

Read `AGENTS.md` and [the project map](../shoppy-release/references/project-map.md). Use the operator-provided environment and deployment definition, not an assumed host, network, or old image tag. This public skill contains no production target.

## Establish the release boundary

Confirm the requested artifact, configuration digest, target service/environment, expected audience, and the user's approval for that exact release. If preparation is incomplete, finish it using `$shoppy-release` before seeking approval. Preserve existing approval when its scope still matches.

Record the currently running image ID, container/service identity, health, and dependencies in a private release record outside Git. Retain the previous image and deployment definition for rollback. Detect configuration drift before replacing anything.

For API updates, review startup migrations and the verified backup/restore plan before restarting: the API container's command runs Better Auth migration, and startup prepares shopping tables. A web-only rollout does not authorize an API/database rollout.

## Roll out the prepared artifact

- Match the candidate's immutable image ID/digest to the verified release record. Do not substitute `latest` or rebuild during deployment.
- Validate the selected Compose definition without dumping interpolated secrets. Use targeted `up --no-build` and `--no-deps` where appropriate to replace only the approved service.
- Keep existing data volumes, external networks, trusted origins, and shared routing. A shared proxy/tunnel restart is necessary only for an approved routing change, with its impact included in the release proposal.
- If a combined Compose file cannot load because unrelated settings are missing, do not invent credentials or restart the whole stack. Use the already-identified service/container or the operator's correct isolated definition.

## Verify and finish

Wait for the service's health check within a bounded deadline. Check local startup/assets and public routing. For web, the read-only helper is:

```sh
node .agents/skills/shoppy-deploy/scripts/smoke-web.mjs --base-url https://shoppy.example.com
```

Add `--oauth` only when MCP OAuth is configured for the selected API. The helper uses GET requests, checks same-origin web assets, API health, anonymous authentication protection, and MCP method handling. It never signs in or changes shopping data. It does not replace browser QA.

Run anonymous desktop/mobile browser checks when available. Use isolated fixtures for authenticated flows; do not create production test accounts, reset a user's password, send notifications, or edit lists just to verify deployment.

Compare unrelated service IDs/start times with the pre-release record. Report the literal live URL, exact deployed artifact, checks and limits, and rollback location without publishing private operator metadata into Git.

On failed startup or public-route verification, stop further rollout. Use the prepared previous artifact/configuration when rollback is within the approved release and data compatibility is established. Do not blindly retry, chain speculative restarts, or restore a database as if an image rollback undid migrations. Preserve diagnostics privately and explain any action that needs further authorization.
