---
name: shoppy-code-review
description: Review Shoppy changes or pull requests for correctness, data access, compatibility, and regressions before merge or release. Use for requested reviews, not every ordinary edit.
---

# Review Shoppy

Establish the requested diff and its base using Git; account for staged, unstaged, and untracked changes. Read the affected code and callers before drawing conclusions. Use [the project map](../shoppy-release/references/project-map.md) to identify transports, clients, and checks.

## Shoppy-specific review targets

Choose the relevant boundaries instead of applying every check to every change:

- **Shopping operations:** REST and tRPC must retain the service layer's ownership and membership checks; MCP calls use the authenticated user. Invitation/share-link acceptance must be explicit. A rejected batch must not partially apply.
- **Shared contracts:** Follow schema changes through SQL rows, service responses, REST/tRPC/MCP input schemas, both clients, and persisted offline changes. Quantity, description, and product links are separate fields. Check upgrade compatibility rather than only empty-database startup.
- **Authentication:** Browser requests use HttpOnly cookies; native sessions are scoped to the selected server. Check trusted origins, reverse-proxy host handling, expiry/revocation, safe return destinations, and token scope. Public signup is disabled intentionally. Do not equate public access to the site with access to shopping data.
- **Client state:** Inspect optimistic rollback, simultaneous item changes, invalidation from SSE, late requests after sign-out, and offline replay after reconnect. Cached data and pending changes must not cross accounts or servers.
- **Architecture:** App Router files should compose feature entry points. Keep feature logic in its feature, reusable UI/network primitives in shared code, and cross-feature composition in widgets. Check behavior and dependency direction; do not demand churn merely to match a preferred naming style.
- **Native behavior:** A JS export does not prove native module compatibility, notification delivery, permissions, or signed-build behavior. Check English/Russian strings when changing the native UI.
- **Public artifacts:** Flag private operator settings, credentials, personal infrastructure, generated caches, and unsupported setup claims. Review descriptions and screenshots as well as code.

## Verification and output

Run checks that can substantiate a suspected issue. Prefer isolated fixtures; never test shopping writes, password resets, migrations, or notifications against production as part of a review. Reuse valid check results when inputs have not changed.

Report actionable findings first, with severity, file/line, a concrete trigger, the impact, and supporting evidence. Separate demonstrated bugs from unresolved questions. If no actionable findings remain, say so and state the actual verification limits. Do not invent findings to fill a quota or report style preferences as release blockers.

A review alone does not authorize edits, a push, or a release. When fixes are requested, implement and verify them within that scope; follow `AGENTS.md` for publication.
