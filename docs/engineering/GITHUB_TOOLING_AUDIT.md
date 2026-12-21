# GitHub Tooling Audit

- Date: 2026-12-21
- Repository: `F:\Development\Projects\PuthiBook` (`habibbrox2/puthiflow`, branch base `main` @ `f561552`)
- Scope: read-only audit of the repository followed by a bounded, non-destructive tooling integration.
- Environment verified locally: Windows 11, Node.js `v24.22.1`, npm `11.19.1`, Python `3.15.1` with pip, Java 17 (Temurin), Android SDK installed, GitHub CLI authenticated as `habibbrox2`.

## 1. Existing architecture (verified)

- **Electron 30.5.1** desktop app for Windows x64: `src/main.js` (main process), `src/preload.js` (contextBridge), `src/index.html` + `src/renderer.js` (vanilla ES-module renderer).
- **React 18.2.0 / react-dom** are runtime dependencies and React component tests exist (`tests/components.test.js`, rendering `docs/legacy/*.unused.js`), but React is **not wired into the shipped renderer**: `src/components/` is empty and `src/renderer.js` has no React imports.
- **Styling**: a single large `src/index.html` (`~108 KB`) with inline CSS and a real design-token layer (`:root` brand palette plus `--pf-*` semantic tokens). No PostCSS, Tailwind, CSS modules or CSS framework.
- **JavaScript only**: no TypeScript, no `tsconfig.json`, no bundler/Vite; the renderer loads native ES modules directly.
- **PDF stack**: vendored pdf.js `4.10.38`, pdf-lib `1.17.1`, tesseract.js 7 for OCR.
- **Tests**: Jest 29 (`jest.config.js`, jsdom default, Babel transform for JSX), 21 suites / 351 tests at audit time.
- **Lint**: ESLint 8 with `.eslintrc.json` (`eslint:recommended`).
- **CI**: `.github/workflows/ci-cd.yml` (Preflight, ESLint, Jest, Windows updater smoke test), `android-build.yml` (Android debug APK), `production-release.yml` (manual main-only release with Windows + Android assets).
- **Security controls already present**:
  - `BrowserWindow`: `contextIsolation: true`, `nodeIntegration: false`, `nodeIntegrationInWorker: false`, `sandbox: true`, `webSecurity: true`.
  - `setWindowOpenHandler` and `will-navigate` restricted by `src/ipc-security.js` (`isAllowedNavigation`, `isTrustedSender`, path authorizer).
  - Strict CSP in `src/index.html` (`default-src 'self'`, `object-src 'none'`, `base-uri 'none'`, `form-action 'none'`).
  - Narrow preload API (`window.puthiflowApi`), no raw `ipcRenderer` exposure.
- **Known security debt (pre-existing, documented)**: unsigned installers/updates and `verifyUpdateCodeSignature: false`; Electron 30 is outside its support window.
- **Git state**: clean working tree; all changes for this task are on a separate branch.

## 2. Candidate evaluation

Maintenance, license and latest release were checked live on 2026-12-21 with `npm view` and the GitHub API. Decision vocabulary: **Adopt**, **Defer**, **Reject**, **Reference only**.

### A. UI/UX and component system

| # | Tool | Latest verified | License | Role | Decision | Reason |
|---|---|---|---|---|---|---|
| 1 | Tailwind CSS | 4.3.5 | MIT | Runtime/style build | **Reject (now)** | Renderer is plain CSS with a token system and no build step. Tailwind 4 needs a build pipeline and would rewrite the styling architecture without measurable benefit. |
| 2 | Radix UI primitives | @radix-ui/react-dialog 1.3.6 | MIT | Runtime dependency | **Reject (now)** | React-only; shipped renderer is vanilla JS. Would only make sense after React is wired in. |
| 3 | shadcn/ui | MIT (repo) | Code generator | **Reject (now)** | Requires React + Tailwind + a component pipeline that do not exist in the shipped app. |
| 4 | Lucide Icons | lucide-react 1.94.0 | ISC | Icons | **Defer** | `src/index.html` already ships a hand-maintained `#pf-icon-sprite`; replacing it is churn without a clear win. Revisit if React UI is adopted. |
| 5 | Storybook | 11.0.7 | MIT | Dev tool | **Defer** | No shipped React component library to catalogue; heavy install. |
| 6 | React Aria | react-aria 3.54.0 | Apache-2.0 | Runtime | **Reject (now)** | React-only and overlaps native HTML controls already used. |
| 7 | TanStack Table | @tanstack/react-table 9.3.1 | MIT | Runtime | **Reject** | No substantial tabular UI; forms tables are handled by pdf.js/pdf-lib.

### B. Design system and visual quality

| # | Tool | Latest verified | License | Role | Decision | Reason |
|---|---|---|---|---|---|---|
| 8 | Penpot | MPL-2.0 | Standalone app | **Reference only** | Design tool, not a project dependency. Existing SVG brand assets and `BRAND_GUIDELINES.md` are the source of truth. |
| 9 | Open Props | 1.7.23 | MIT | Dev dependency CSS | **Defer** | Existing `--pf-*` token layer already covers the need; adding a second token system would duplicate it. |
| 10 | Google Fonts | google/fonts (active) | OFL/Apache per family | Font source | **Reference only** | App is offline/local; fonts are bundled in `assets/`. Never fetch fonts at runtime (CSP forbids it). |

### C. Testing and quality

| # | Tool | Latest verified | License | Role | Decision | Reason |
|---|---|---|---|---|---|---|
| 11 | Playwright | @playwright/test 1.66.1 | Apache-2.0 | Dev dependency | **Adopt** | Official Electron support (`_electron`); fills the missing end-to-end gap (app launch, window, PDF open). |
| 12 | Vitest | 5.1.2 | MIT | Dev dependency | **Reject** | Duplicate of the working Jest setup; migration has no measurable benefit. |
| 13 | React Testing Library | 16.3.3 | MIT | Dev dependency | **Defer** | Current component tests already render React with `react-dom/client`; RTL helps only if React UI becomes shipped. |
| 14 | Storybook | 11.0.7 | MIT | Dev tool | **Defer** | Same as above: no shipped component library to document. |
| 15 | axe-core | axe-core 4.14.1 (`@axe-core/playwright` 4.14.1 rejected) | MPL-2.0 | Dev dependency | **Adopt** | Automated accessibility checks on the real renderer. `@axe-core/playwright`'s `AxeBuilder` is incompatible with Electron (it opens a new page; `Target.createTarget` is unsupported), so axe-core is injected through Playwright's `evaluate` and run in the existing window.

### D. Security and dependency auditing

| # | Tool | Latest verified | License | Role | Decision | Reason |
|---|---|---|---|---|---|---|
| 16 | Semgrep | LGPL-2.1 | Standalone/CI tool | **Defer** | Python 3.15 on this machine is ahead of Semgrep's supported Python range; prefer the official CI action later. |
| 17 | Gitleaks | MIT | Standalone/CI tool | **Recommend (docs)** | Valuable secret scanning, but requires a binary install; not selected as one of the three. |
| 18 | Trivy | Apache-2.0 | Standalone/CI tool | **Recommend (docs)** | Useful filesystem/image scanning; requires a binary install. |
| 19 | OSV-Scanner | Apache-2.0 | Standalone tool | **Adopt** | Directly audits `package-lock.json` for known vulnerabilities; official Google tool; runs locally as a single binary and in CI. |
| 20 | OWASP Cheat Sheet Series | CC-BY-SA-4.0 | Reference | **Reference only** | Guidance, not an installable dependency. |
| 21 | Electron security docs | electron/electron (MIT) | Reference | **Reference only** | Used for the security review; no install.

## 3. Selected tools (the three highest-value integrations)

1. **Playwright (`@playwright/test`)** - Electron end-to-end smoke test: launches the real app, asserts the window/title, opens a sample PDF, captures a screenshot. Highest value because there is currently no E2E coverage at all.
2. **axe-core (`axe-core`)** - accessibility scan of the real renderer inside the Playwright run; no existing accessibility automation. (`@axe-core/playwright` was tried first and rejected: its AxeBuilder is incompatible with Electron.)
3. **OSV-Scanner** - dependency vulnerability scanning of the committed lockfile; no existing dependency security scanning in the repository.

Rejected as "top three" but documented: Gitleaks, Semgrep, Trivy (binary/toolchain friction or unsupported Python), Tailwind/Radix/shadcn (architecture mismatch), Vitest (duplicate).

## 4. Functionality that must be preserved

- All PDF viewing/editing/OCR/form/annotation features and their IPC surface.
- Electron security settings (contextIsolation, sandbox, no nodeIntegration, CSP, navigation policy).
- Jest suite, ESLint rules, packaging scripts (`make`, `dist`), and release workflows.
- Brand assets and the existing design tokens.

## 5. Dependency conflicts and risks

- **Electron 30 + Playwright**: Playwright's `_electron` launches the installed Electron binary from `node_modules`; no Electron upgrade is required. Playwright itself does not need browser downloads for Electron tests (`npx playwright install` is not required, though `--with-deps` is irrelevant on Windows).
- **axe-core MPL-2.0**: file-level copyleft; used unmodified as a dev dependency, so no source-disclosure obligation for this MIT project.
- **OSV-Scanner binary**: standalone executable, not an npm dependency. Kept outside version control (`tools/bin/`, gitignored) with a documented install script; no global install.
- **Existing vulnerabilities**: Electron 30 and other pinned packages are expected to produce OSV findings. The scan reports them; it must not be silently made non-blocking without recording the reason.

## 6. Security concerns found in the audit

1. Unsigned installer/updater with `verifyUpdateCodeSignature: false` (pre-existing, documented owner-level risk).
2. Electron 30 is EOL; dependency scanning should make this visible.
3. No secret scanning in CI (recommended follow-up: Gitleaks).
4. No static analysis beyond ESLint (recommended follow-up: Semgrep action).
5. Release keystore is stored outside the repository (`~/.android/keystores/puthiflow-release`) - correct, but must never be committed.

## 7. Proposed integration plan (executed in this task)

```powershell
# 1. Testing + accessibility (local dev dependencies, exact lockfile update)
npm install --save-dev @playwright/test axe-core

# 2. Vulnerability scanning (standalone binary, not a global install)
powershell -File scripts/install-osv-scanner.ps1
```

Configuration:
- `playwright.config.js` - `tests/e2e` test directory, Windows target, trace on first retry, HTML report.
- `tests/e2e/app.smoke.spec.js` - Electron launch + PDF open + axe accessibility scan.
- `package.json` scripts: `test:e2e`, `security:deps`.
- `.gitignore`: Playwright reports/results and `tools/bin`.
- `ci-cd.yml`: Windows Playwright job and an OSV scan job.
- Documentation: `docs/engineering/TOOLING_INTEGRATION.md`, `docs/security/ELECTRON_SECURITY_REVIEW.md`, `docs/testing/TESTING_GUIDE.md`.

## 8. Expected benefits

- Regression safety on the real Electron shell (window, IPC, PDF render) that Jest/jsdom cannot catch.
- Accessibility violations surfaced automatically with WCAG rules on the real UI.
- Known vulnerable dependency versions visible before release, supporting the planned Electron upgrade.

## 9. Evidence

- `package.json`, `jest.config.js`, `.eslintrc.json`, `babel.config.js`, `src/main.js`, `src/preload.js`, `src/ipc-security.js`, `src/index.html`, `.github/workflows/*.yml`.
- Live metadata checks: `npm view <pkg> version license time.modified` and `gh api repos/<owner>/<repo>` on 2026-12-21.
