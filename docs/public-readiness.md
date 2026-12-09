# Public release readiness

This is a preparation record, not a claim that the project has been publicly released. Repository publication requires the maintainer's explicit approval.

## Completed

- MIT project license, preserved template attribution, and third-party component notice.
- Portable setup instructions, contributor guidance, security-reporting guidance, and architecture documentation.
- Feature-based web application with shadcn/ui primitives and shared web/native design tokens.
- Disposable-account browser verification of shopping, collaboration, authentication, failure recovery, and responsive layouts.
- Operator configuration and private features excluded from the intended public source. History sanitization requires the separate verification described in the public-release skill.

## Before publication

- Confirm GitHub-side removal of any previously reachable private objects, cached views, pull-request references, or uploaded artifacts. A rewritten default branch does not erase existing clones or server caches.
- Enable a private vulnerability-reporting channel and verify it is available before advertising it.
- Resolve or explicitly assess the remaining inherited Expo dependency advisories. The current lockfile audit reports seven affected packages: four moderate and three high, with no critical findings. Advisory counts are time-sensitive; rerun `npm audit` before release.
- Verify the signed native build on a physical device, including notifications, keyboard behavior, offline synchronization, and accessibility text scaling. An iOS JavaScript export does not establish native binary compatibility.

## Dependency findings

The outstanding paths run through Expo Router's `query-string`/`decode-uri-component` and Expo fingerprint tooling's `glob`/`minimatch`. Some are build-tool dependencies; the URI decoder also requires assessment for native deep-link parsing. Do not treat every finding as an exposed server vulnerability, or dismiss all of them as development-only.

Relevant upstream advisories include [URI decoder exponential decoding](https://github.com/advisories/GHSA-vcc3-ghjq-m6fr), [URI decoder quadratic replacement](https://github.com/advisories/GHSA-qr28-fpjm-wq7f), [glob ignore expansion](https://github.com/advisories/GHSA-qxr8-q827-836c), and [minimatch amplification](https://github.com/advisories/GHSA-g3hv-75wg-m249).

Safe compatible lockfile updates have been applied. Do not use `npm audit fix --force` to cross Expo SDK versions or override CommonJS dependencies with ESM-only versions without a supported SDK migration and native validation.
