# Electron Security Review

- Date: 2026-12-21
- Scope: `src/main.js`, `src/preload.js`, `src/ipc-security.js`, `src/index.html`, dependency state of `package-lock.json`
- Method: source inspection plus `osv-scanner scan source -L package-lock.json` (OSV-Scanner 2.8.0)

## Verified controls

| Control | Evidence | Status |
|---|---|---|
| `contextIsolation` | `src/main.js:439` `contextIsolation: true` | PASS |
| `nodeIntegration` | `src/main.js:440-441` `false`, including workers | PASS |
| `sandbox` | `src/main.js:442` `sandbox: true` | PASS |
| `webSecurity` | `src/main.js:443` `true` | PASS |
| Narrow preload API | `src/preload.js` exposes only named methods on `window.puthiflowApi`; no raw `ipcRenderer` | PASS |
| IPC sender validation | `src/ipc-security.js` `isTrustedSender`, used by main-process handlers | PASS |
| Navigation policy | `src/main.js:453-468` `setWindowOpenHandler` + `will-navigate` through `isAllowedNavigation` | PASS |
| External URL validation | `src/external-url.js` allows only plain HTTPS URLs | PASS |
| Path authorization | `src/ipc-security.js` `createPathAuthorizer`; file access only for user/OS-selected paths | PASS |
| Content Security Policy | `src/index.html` meta CSP: `default-src 'self'`, `script-src 'self'`, `object-src 'none'`, `base-uri 'none'`, `form-action 'none'` | PASS |

No control was weakened for any tool. The Playwright accessibility scan injects axe-core through the debugging protocol; the application CSP is unchanged.

## Dependency scan findings (2026-12-21)

Command: `npm run security:deps` (`osv-scanner scan source -L package-lock.json`)

- 200 advisories in the lockfile; packages marked production in the lockfile reported 0.
- Largest affected packages: `tar` (79), **Electron 30.5.1 (45)**, `xmldom` (16), `tmp` (8), `minimatch` (7), `semver` (6).
- Electron is listed as a devDependency but is the runtime shell of every packaged build, so its 45 advisories are production-relevant despite the lockfile classification.
- Most other findings are in build/test-only transitive dependencies (electron-builder/forge toolchains).

The scan exits non-zero when vulnerabilities exist; this is expected until the dependency triage is done.

## Recommendations

1. **Upgrade Electron** from 30.5.1 to a supported release (highest value; needs compatibility testing of the renderer, preload and updater).
2. **Code signing and updater trust**: installers are unsigned and `verifyUpdateCodeSignature` is `false` (pre-existing owner-level risk).
3. **Secret scanning**: add Gitleaks to CI (no secrets are committed today; the Android release keystore lives outside the repository).
4. **Static analysis**: add Semgrep with the Electron/JavaScript rules in CI.
5. **Filesystem scanning**: add Trivy for the packaged artifacts once signing is addressed.
6. Keep `npm audit`/OSV output triaged before each production release.

## References

- OWASP Cheat Sheet Series (Electron and Node security guidance)
- Electron security documentation (`electron/electron`)
- `docs/engineering/GITHUB_TOOLING_AUDIT.md`, `docs/engineering/TOOLING_INTEGRATION.md`
