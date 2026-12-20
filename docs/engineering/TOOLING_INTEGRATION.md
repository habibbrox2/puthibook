# Tooling Integration

- Date: 2026-12-21
- Related audit: `docs/engineering/GITHUB_TOOLING_AUDIT.md`
- Branch: `feat/engineering-tooling` (based on `main`)

## Installed tools

| Tool | Version | Type | License | Why |
|---|---|---|---|---|
| `@playwright/test` | 1.66.1 | npm devDependency | Apache-2.0 | Electron end-to-end testing with the official `_electron` API; no browser download is needed for Electron targets. |
| `axe-core` | 4.14.1 | npm devDependency | MPL-2.0 | Automated WCAG 2.0/2.1 A/AA accessibility scan of the real renderer inside the Playwright test. |
| OSV-Scanner | 2.8.0 | Standalone binary in `tools/bin` (gitignored) | Apache-2.0 | Known-vulnerability scan of `package-lock.json` against the OSV database. |

`@axe-core/playwright` was evaluated first but rejected: its `AxeBuilder` opens a new page for the frame, and Electron does not support `Target.createTarget`. axe-core is therefore injected through Playwright's `evaluate` (which runs over the debugging protocol, outside the page CSP) and executed in the existing window.

## Installation

```powershell
# Testing + accessibility (reproducible through package-lock.json)
npm install

# OSV-Scanner (pinned v2.8.0, checksum-verified, no global install)
npm run tools:osv
```

`scripts/install-osv-scanner.ps1` downloads `osv-scanner_windows_amd64.exe` from the pinned GitHub release, verifies it against the published `osv-scanner_SHA256SUMS`, and writes it to `tools/bin/osv-scanner.exe` (gitignored).

## Usage

```powershell
npm run test:e2e        # Playwright: real Electron app + axe scan + sample PDF
npm run security:deps   # OSV-Scanner on package-lock.json (requires npm run tools:osv once)
npm test                # existing Jest suite
npm run lint            # existing ESLint
```

Playwright writes its report to `test-results/playwright-report` and the passing screenshot to `test-results/e2e/sample-open.png` (both gitignored).

## What the E2E test covers

`tests/e2e/app.smoke.spec.js`:

1. Launches the real main process (`src/main.js`) with Electron.
2. Asserts the window title is PuthiFlow.
3. Runs axe-core with the `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` tags and fails on `critical`/`serious` violations.
4. Opens the bundled sample PDF through the empty-state button.
5. Asserts the file name and a rendered pdf.js page canvas.

The first run found two real issues, both fixed:

- `#btn-mode-toggle` had an `aria-label` that did not contain its visible text (`label-content-name-mismatch`, WCAG 2.5.3).
- Six text/background combinations used brand blue `#0EA5E9` at 2.2–2.8:1 contrast (the CI run then found a seventh in the sidebar, `#nav-open > .si-label` at 2.35:1). Accessible `--pf-primary-text`/`--pf-primary-solid` tokens (`#0369A1`, ≥4.6:1 on the tested surfaces) now cover text and filled primary buttons; the brand accent stays for decorative use. The test also forces the persisted sidebar open so the scan is deterministic across machines.

## CI integration

`.github/workflows/ci-cd.yml` gained an `Electron E2E (Playwright + axe)` job on `windows-latest` (after Preflight) that runs `npm run test:e2e` and uploads `test-results/` on failure. The existing ESLint, Jest and Windows updater jobs are unchanged.

OSV-Scanner is **not** a blocking CI gate yet. A scan of the current lockfile reports 200 advisories (see the security review), mostly in transitive dev dependencies and 45 for Electron 30.5.1, so a blocking job would fail every pull request until the dependency/EOL upgrade work is planned. The local command is documented and the integration is advisory until that triage happens.

## Rejected or deferred tools

| Tool | Decision | Reason |
|---|---|---|
| Tailwind CSS, Radix UI, shadcn/ui, React Aria | Rejected now | The shipped renderer is vanilla JS with an established CSS token system and no build step; React is only used by legacy components in tests. |
| Vitest | Rejected | Duplicates the working Jest setup. |
| Storybook, React Testing Library | Deferred | No shipped React component library to test or document. |
| TanStack Table | Rejected | No substantial tabular UI. |
| Open Props | Deferred | Would duplicate the existing `--pf-*` token layer. |
| Lucide | Deferred | Existing SVG icon sprite is used by the shipped renderer. |
| Semgrep | Deferred | Local Python 3.15 is ahead of Semgrep's supported range; use the CI action later. |
| Gitleaks, Trivy | Recommended follow-up | Require binary installs; valuable once dependency scanning is triaged. |
| Penpot, Google Fonts, OWASP Cheat Sheets, Electron docs | Reference only | Standalone/reference resources, not dependencies. |

## Remaining risks and limitations

- Electron 30 is EOL; OSV reports 45 advisories for the installed version. Upgrading Electron is the highest-value security follow-up and needs a separate migration.
- The Playwright job requires a Windows desktop session, which GitHub's `windows-latest` runner provides; locally the app window opens briefly.
- axe-core covers automated checks only; manual keyboard/screen-reader review is still needed.
