---
name: shoppy-public-release
description: Prepare Shoppy for public source distribution by auditing private material, documentation, licensing, dependencies, and release claims. Also handles explicitly requested repository/history sanitization; it does not make the repository public automatically.
---

# Prepare Shoppy for public distribution

Read `AGENTS.md` and [the project map](../shoppy-release/references/project-map.md). Establish whether the request is a readiness review, authorized cleanup, or publication. Inspect repository visibility and refs without changing them. Do not infer publication permission from "prepare for public release".

## Assess what a new user receives

- Inspect tracked and untracked candidate files, Git history, commit messages, author contact metadata, and intended release artifacts. `.gitignore` does not remove a previously committed file.
- Identify credentials, operator-only integrations, private addresses/hosts, home directories, tunnel and signing configuration, account/project identifiers, private screenshots, database files, browser state, release logs, and host-specific runbooks. Distinguish actual operator data from reserved-domain examples, synthetic test values, and legitimate copyright attribution.
- Ask about unclear private feature boundaries while continuing independent review. Remove a private feature's routes, MCP registrations, persistence declarations, manifests/lockfile dependencies, tests, and docs together when cleanup is authorized. Do not leave a broken import or disclose the removed feature's name in new public documentation.
- Use placeholders or environment-supplied values in portable setup examples. Preserve the running private installation unless a separate deployment is approved.
- Verify root licensing and third-party notices. Do not assume a template's license covers the project or choose a new project license without the user's direction.
- Verify the README from a clean setup: Node/npm requirements, environment variables, independent secrets, migrations, account creation, browser/native differences, and supported auth/recovery behavior. Do not advertise a live demo or a passing CI badge unless one actually exists and is intended for public access.
- Check the lockfile and relevant dependency/security reports. Investigate findings in the release's actual runtime rather than blindly applying major-version fixes.
- Check contributor guidance, a private vulnerability-reporting path, and publicly stated support/limitations. Report unknown privacy or store-review requirements as unresolved rather than claiming compliance.

## History and publication

When the user explicitly requests history cleanup, follow [the history-cleanup procedure](references/history-cleanup.md). Rewriting history is not a substitute for rotating a credential that was exposed.

For ordinary readiness work, present evidence-backed blockers and improvements without rewriting refs or changing GitHub visibility. For authorized cleanup, make and validate the changes. Commit/push only within the user's authorized scope. Public GitHub releases, registry publication, store submission, and changing repository visibility are separate external actions.

Leave a concrete readiness result: source/refs inspected, removed categories, checks run, unresolved decisions, and the remaining publication steps. Never claim that GitHub caches, forks, or existing clones were erased just because the default branch was rewritten.
