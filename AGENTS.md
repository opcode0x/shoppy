# Repository instructions

## Release and deployment approval

- Never publish or deploy changes without the user's explicit approval for that specific release.
- This includes EAS OTA updates, TestFlight or App Store builds and submissions, production API deployments, and pushing release changes to a hosted production environment.
- Prepare and verify the proposed release first. Then summarize what will be published and ask for approval. Proceed only after the user approves that specific release.
- Approval for an earlier release does not authorize a later one. If the user's request is ambiguous about publishing, ask before publishing.
- Local edits, builds that remain unpublished, and local verification do not require release approval.

## Repository skills

Versioned skills live in `.agents/skills`. Read the relevant `SKILL.md` when the task calls for it:

- `shoppy-code-review`: evidence-based review of Shoppy's client/service boundaries and regressions.
- `shoppy-ui-qa`: browser/native usability, accessibility, and failure-state verification.
- `shoppy-release`: prepare a specific artifact and a reviewable release proposal.
- `shoppy-deploy`: deploy an approved server artifact, verify it, and use its prepared rollback.
- `shoppy-public-release`: public-source readiness and explicitly requested history sanitization.

Keep operator-only integrations, signing settings, host configuration, release records, and backups outside the public tree. Skill instructions and examples must remain portable; they must not embed production account or infrastructure identifiers.

## Web architecture and design

Keep App Router files thin. Product logic belongs in `apps/web/src/features`, cross-feature composition in `widgets`, and reusable primitives/providers in `shared`. Import other features through their public entry points; shared code must not depend on features.

Use the existing shadcn/ui primitives for web UI. Shared product colors, type scale, geometry, and motion are defined in `packages/shared/src/design.ts` and adapted by both clients. Preserve reduced-motion support and accessible touch/keyboard behavior.
