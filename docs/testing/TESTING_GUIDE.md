# Testing Guide

- Date: 2026-12-21

## Test layers

| Layer | Command | Tool | Where |
|---|---|---|---|
| Unit/integration | `npm test` | Jest 29 + jsdom | `tests/*.test.js` |
| Electron E2E + accessibility | `npm run test:e2e` | Playwright 1.66 + axe-core 4.14 | `tests/e2e/*.spec.js` |
| Lint | `npm run lint` | ESLint 8 | repository |
| Dependency vulnerabilities | `npm run security:deps` | OSV-Scanner 2.8 | `package-lock.json` |

## Setup

```powershell
npm install
npm run tools:osv   # once; installs the pinned OSV-Scanner into tools/bin
```

## Running

```powershell
npm test
npm run test:e2e
npm run lint
npm run security:deps
```

Playwright tips:

- The Electron test launches the real app window; it needs a desktop session (Windows locally, `windows-latest` in CI).
- `npx playwright test --ui` opens the interactive runner.
- `npx playwright test --grep "sample PDF"` runs one test.
- Failures keep a trace in `test-results/playwright/`; open it with `npx playwright show-trace <trace.zip>`.
- The HTML report is in `test-results/playwright-report/` (`npx playwright show-report`).

## Accessibility testing

`tests/e2e/app.smoke.spec.js` injects axe-core into the live window and runs the `wcag2a`, `wcag2aa`, `wcag21a` and `wcag21aa` rule tags. The test fails on `critical` or `serious` violations; the JSON summary is printed in the assertion message. Automated checks do not replace manual keyboard and screen-reader review.

## CI

`.github/workflows/ci-cd.yml` runs on pushes/PRs to `main`/`clean-main`:

- Preflight (required tracked files)
- ESLint
- Jest Tests
- Windows Auto-Update Artifact Smoke Test
- Electron E2E (Playwright + axe) on `windows-latest`

`Android Build` (`.github/workflows/android-build.yml`) covers Android changes. Production releases are dispatched manually from `main` through `production-release.yml`.

## Current baseline

- Jest: 21 suites / 351 tests passing.
- Playwright: 1 Electron smoke test passing (launch, axe, sample PDF canvas).
- OSV-Scanner: 200 advisories in the lockfile (see `docs/security/ELECTRON_SECURITY_REVIEW.md`); non-blocking until triaged.
