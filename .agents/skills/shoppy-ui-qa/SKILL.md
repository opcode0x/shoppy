---
name: shoppy-ui-qa
description: Audit or fix Shoppy web/native usability and accessibility through realistic shopping flows, responsive layouts, and failure states. Use for requested UX work or substantial user-flow changes, not unrelated backend edits.
---

# Verify Shoppy's shopping experience

Identify web, native, or both. Preserve the user's chosen framework and Shoppy's established visual language. Read [the project map](../shoppy-release/references/project-map.md) for entry points and test commands.

## Observe before changing

Use synthetic accounts and a disposable database. Do not sign into a user's production account, reset their password, seed live lists, or capture personal shopping data for an audit. Inspect actual rendered states when browser/device tooling is available; distinguish source findings from observed behavior.

Choose representative flows:

- Sign in/out, expired sessions, password visibility/change, and recovery guidance that matches the server's actual capabilities.
- Create/find/rename lists; add/edit/complete/archive/restore items; invitations, share-link acceptance, ownership/member controls, and collaboration updates.
- Short and maximum-length names/categories/notes, zero/one/many items, empty searches, failed loading, denied clipboard access, slow saves, and rejected optimistic updates.
- Narrow phones (including 320px), typical phones, tablet, and desktop for the web. Check keyboard navigation, focus restoration, Escape/outside dismissal, visible labels/errors/actions, touch targets, wrapping, and reduced motion. Check native safe areas, keyboard avoidance, translations, and relevant device-only behavior separately.

Prioritize a broken task, lost draft, misleading error, inaccessible control, or content overflow before cosmetic preferences. Avoid changing every screen merely to impose a new style.

## Fix and verify

Keep product behavior in its feature. Keep reusable dialogs, menus, error feedback, and input primitives in shared UI; cross-feature navigation belongs in widgets. Preserve thin route adapters.

For pending/optimistic operations, inspect per-item disabling, concurrent changes, rollback, late responses, sign-out, and reconnect. Keep the next quick-add draft intact when the previous item saves. Protect unsaved edits from incidental dismissal and prevent a saving dialog from disappearing.

Report validation in plain language without exposing implementation details. Move focus/scroll when needed so the error and the action are both visible. Do not silently swallow clipboard failures or offer email password recovery when no delivery path exists.

Build before running the production browser suite. Add meaningful regression coverage for demonstrated high-impact failures; avoid tests that just match CSS classes or generated copy. Do not repeat broad checks without changed inputs or unresolved failures.

Inspect resulting screenshots rather than treating a passing overflow assertion as a complete visual review. Report fixes, actual browser/device coverage, and any remaining limits. Publication still follows `AGENTS.md`; a local UX fix is not authorization for a new deployment.
