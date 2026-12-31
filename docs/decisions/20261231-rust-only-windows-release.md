# ADR: Retire the Electron Windows app and release the native Rust app (v2.0.0)

- Date: 2026-12-31
- Status: accepted

## Context

Since 1.4.21, `main` contains both the legacy Node.js + Electron Windows app
(`src/`, `package.json`, `build/installer.nsh`, Jest/Playwright tests, the
Cloudflare `latest.yml` update feed) and the Phase 3 native Rust/egui workspace
(`apps/puthibook`, `crates/`, `packaging/windows`). Publishing both as the same
`PuthiBook-Setup-<version>.exe` is ambiguous, doubles CI/release work, and keeps
the retired Electron runtime and dependencies in the release path.

Owner decision (2026-12-31):
- Delete the Node.js + Electron Windows app completely.
- Release the native Rust app as **v2.0.0** (clean major cut from 1.4.21).
- Publish both the Rust portable ZIP and a **new Rust NSIS setup** executable.
- Keep Android release APKs in the unified release workflow.
- Users on Electron 1.4.x receive a release-note + manual uninstall notice;
  no automatic uninstall bridge is built in this transition.

## Decision

1. **Removal:** delete `src/`, `tests/` (Jest/Playwright), `build/installer.nsh`,
   `cloudflare/puthibook-updates/`, `package.json`, `package-lock.json`, Node
   linter/test configs, and Electron-only scripts. CI and release workflows no
   longer require Node.js or npm.
2. **Versioning:** `scripts/release-version.py` (Python stdlib) reads and bumps
   `[workspace.package]` in `Cargo.toml`, the 35 internal `path = "crates/..."`
   dependency requirements, `Cargo.lock` workspace entries, and Android
   `gradle.properties`. `prepare-release` uses this helper instead of `npm version`.
3. **Windows assets:**
   - `puthibook-<version>-windows-x64-portable.zip` (built by
     `build-native-windows`, also the `craft-update` feed asset).
   - `PuthiBook-Setup-<version>.exe` built by `makensis` from
     `packaging/windows/puthibook-installer.nsi` with the signed `puthibook.exe`.
     Per-user install under `%LOCALAPPDATA%\Programs\PuthiBook`, HKCU uninstall
     entry, Start Menu/Desktop shortcuts, and legacy `PuthiBook.*` /
     `PuthiFlow.*` Explorer key cleanup (`packaging/windows/shell-cleanup.nsh`).
   - Both the executable and the NSIS setup are signed via
     `packaging/windows/sign.ps1 -Required -AllowUntrustedRoot` using the
     existing `CSC_LINK`/`CSC_KEY_PASSWORD` secrets.
4. **CI:** `.github/workflows/ci-cd.yml` verifies Cargo workspace compilation,
   Bengali/Bijoy/OCR, redaction and engine tests, plus a Windows NSIS installer
   smoke (`scripts/rust-installer-smoke.ps1`).
5. **Release notes:** the publish job prepends a migration notice telling 1.4.x
   users to uninstall the old Electron app manually; `latest.yml` and
   `.blockmap` are no longer published.

## Consequences

- `craft-update` reads GitHub Releases of `habibbrox2/puthibook` and prefers
  `puthibook-<version>-windows-x64-portable.zip`; version monotonicity starts at
  `2.0.0`, so 1.4.21 Electron installs do not see a downgrade. The retired
  Cloudflare `latest.yml` feed is no longer updated.
- The configured `CSC_LINK` certificate is self-signed: signatures are applied
  with SHA-256 and an HTTPS RFC3161 timestamp, but SmartScreen will still show
  "Unknown publisher" and `craft-update` may refuse in-place self-update until a
  trusted code-signing certificate is configured. `-AllowUntrustedRoot` only
  accepts valid signature integrity (status `Valid` or `UnknownError`), never a
  corrupt or missing signature.
- MSI (D2/D3) remains out of scope; the new NSIS setup is the shipping Windows
  installer for the native app.

## Evidence

- `.github/workflows/ci-cd.yml`, `.github/workflows/production-release.yml`
- `packaging/windows/puthibook-installer.nsi`, `packaging/windows/shell-cleanup.nsh`,
  `scripts/rust-installer-smoke.ps1`, `scripts/release-version.py`,
  `packaging/windows/sign.ps1`
