---
name: shoppy-release
description: Prepare and verify a specific Shoppy web, API, or mobile release, including artifacts, compatibility, release notes, and rollback. Use before publishing a version, not for routine development.
---

# Prepare a Shoppy release

Read `AGENTS.md` and [the project map](references/project-map.md). Establish the target: web, API, native build, or OTA update. Do not bundle targets merely because their sources share a repository.

## Build a reviewable proposal

1. Record the source commit and any working-tree differences. For a public release, produce the artifact from an identified, reproducible source snapshot. Keep secrets and operator configuration outside the tracked release record.
2. Select checks for the actual change. Root TypeScript/tests cover contracts and service behavior; the web production build/browser suite covers browser flows; native changes need the appropriate Expo export and, when relevant, a signed-device check. A successful export is not proof of push delivery or native compatibility.
3. Build the candidate without replacing a running service. Give Docker artifacts a new release identity and record the immutable image ID/digest. Confirm static assets are packaged and the standalone web server runs as a non-root user. Keep configuration separate from the image.
4. Check API/client compatibility when either contracts or migrations change. Include already-installed mobile versions and persisted offline operations. For database changes, prove the upgrade on a disposable fixture and establish backup/restore and rollback limits before production migration.
5. Prepare release notes stating behavior, known limits, evidence, and unresolved blockers. Record artifact identity, intended environment/audience, exact actions, dependent services, migration effects, and rollback. Host-specific runbooks belong outside the public repository.

## Mobile selection

Inspect `apps/mobile/app.json`, `apps/mobile/eas.json`, and the selected operator's Expo configuration. Public defaults are examples, not credentials for the maintainer's app.

- JS/assets-only changes may be candidates for OTA only when compatible with the installed runtime and selected update channel.
- A new native module, config plugin, permission, native configuration, or runtime incompatibility requires an appropriate new binary. Do not reuse an old runtime merely to make an update publish.
- Verify exact EAS project, platform, channel/profile, runtime, app identifier, and destination. EAS cloud builds upload source; submissions, TestFlight distribution, OTA updates, and store publication are distinct actions to include in the proposal.
- Choose an explicit build/update ID for submission. Do not rely on an unrelated `--latest` result.

## Approval and handoff

`AGENTS.md` requires approval for the specific prepared release. Complete authorized local work first, then present the proposal. Existing approval for that exact proposal remains valid; do not ask twice. A different artifact, target, audience, or material migration requires a revised proposal and appropriate approval.

For approved server deployment, use `$shoppy-deploy`. If publication is not approved, leave a concrete prepared artifact and explain the remaining approval without performing the external action. Creating a public GitHub release or changing repository visibility also needs its own explicit authorization; code readiness is not publication.
