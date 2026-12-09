# Contributing to Shoppy

Bug reports, reproducible examples, and focused pull requests are welcome. Check existing issues before starting a large change. For vulnerabilities, follow [SECURITY.md](SECURITY.md).

## Set up

Use Node.js 22+ and npm. Follow the [local development instructions](README.md#local-development), including the API environment file and an independent local secret. Do not copy production credentials or data into a development fixture.

## Code boundaries

Read [the architecture guide](docs/architecture.md). Keep Next.js routes thin, put product logic in its feature, and keep reusable UI in shared code. Use the existing shadcn/ui primitives before adding another component system. Shopping authorization and transactions belong in the API service layer; transports and clients must not duplicate or bypass those checks.

Keep API/schema changes compatible with installed native clients and persisted offline changes, or explain the migration plan. Update both English and Russian strings when changing the native UI. Keep browser/native limitations accurate in the documentation.

## Verify a change

```sh
npm run typecheck
npm test
```

For web changes, also build and run the relevant browser checks:

```sh
npm run build:web
npm run test:e2e -w @shoppy/web
```

The browser suite uses disposable data; generated screenshots are written under ignored `dist/web-qa/`. Native exports and real-device checks are needed when the change affects native configuration or device behavior. A passing JS export does not prove notification delivery or signed-build behavior.

Choose regression tests for meaningful behavior, especially authorization, data upgrades, concurrency, and lost edits. Avoid tests that merely repeat an implementation detail.

## Pull requests

Explain the concrete problem, the resulting behavior, and the verification performed. Include synthetic screenshots for visual changes. Call out contract, migration, runtime, or release implications. Keep unrelated work separate where practical.

Never commit credentials, private deployment records, signing files, local databases, personal screenshots, or operator-only integrations. Use reserved-domain examples and environment variables for documentation. Publication and deployments follow [AGENTS.md](AGENTS.md); a merged change is not automatically approval for a production rollout.
