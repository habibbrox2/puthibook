# PuthiBook Release Audit

**Date:** December 21, 2026
**Scope:** `.github/workflows/` (3 pipelines), installer configuration, update feed, signing.

---

## 1. Pipeline Inventory

### 1.1 `ci-cd.yml` - continuous integration
- Trigger: pushes/PRs to `main` / `clean-main`.
- Jobs: lint, Jest, Windows build smoke test (installs and produces `PuthiFlow-Setup-*.exe`).
- Brand references: installer glob `PuthiFlow-Setup-*.exe` (line ~114, 132).

### 1.2 `production-release.yml` (`build-android` job) - Android CI
- Trigger: manual `workflow_dispatch` from `main` (same as Windows releases).
- Output: signed release APK (built as part of the unified production release).

### 1.3 `production-release.yml` - manual production release
- Trigger: `workflow_dispatch` only (manual - compliant with "keep release workflows manual").
- Release flow:
  1. Bump version in `package.json` and Android `gradle.properties` (version + versionCode).
  2. Create immutable tag with message `PuthiFlow $TAG`.
  3. Build Windows portable package (`dist/PuthiFlow-win32-x64` -> `PuthiFlow-Portable-Windows-x64.zip`).
  4. Build NSIS installer (`installer/PuthiFlow-Setup-*.exe`, `latest.yml`, `.blockmap`).
  5. Build signed Android APKs (`puthiflow-android-*.apk`, plus armeabi-v7a variant).
  6. Verify artifacts (`test -s` checks, `latest.yml` path grep, SHA256SUMS).
  7. Publish GitHub Release titled `PuthiFlow ${{ tag }}`.
  8. Clean up temporary branch.
- Secrets: `PDFCRAFT_KEYSTORE_BASE64`, `PDFCRAFT_KEYSTORE_PASSWORD`, `PDFCRAFT_KEY_ALIAS`, `PDFCRAFT_KEY_PASSWORD` (Android signing).

## 2. Release Artifact Names (current)

| Artifact | Current name |
|---|---|
| Windows installer | `PuthiFlow-Setup-<version>.exe` |
| Installer blockmap | `PuthiFlow-Setup-<version>.exe.blockmap` |
| Update manifest | `latest.yml` |
| Portable | `PuthiFlow-Portable-Windows-x64.zip` |
| Android | `puthiflow-android-<version>.apk`, `...-armeabi-v7a.apk` |
| Checksums | `SHA256SUMS.txt` |
| Release title | `PuthiFlow <tag>` |

## 3. Security Findings

| Finding | Class | Notes |
|---|---|---|
| Windows installers unsigned | Security risk | Owner-level documented risk |
| `verifyUpdateCodeSignature: false` in NSIS config | Security risk | Updates not signature-verified |
| Android release signing requires secrets | Correct control | Fails rather than debug-signs |
| Secrets never committed (audited) | Pass | `PDFCRAFT_*` names only in workflow config |
| Manual dispatch only | Pass | Matches operating rules |

## 4. Release Readiness Checklist for PuthiBook

- [ ] Update all artifact names from `PuthiFlow-*` to `PuthiBook-*` in the three workflows.
- [ ] Keep `latest.yml` continuity: verify an installed pre-rename build can still resolve the feed.
- [ ] Rebuild ICO from the PuthiBook master (done: `assets/brand/puthibook/puthibook.ico`, 7 sizes).
- [ ] Point installer/forge config at the new ICO.
- [ ] Verify installer upgrade from a simulated old PuthiFlow installation.
- [ ] Verify version synchronization (`package.json` = gradle.properties = tag).
- [ ] Verify SHA256SUMS covers every shipped artifact.
- [ ] Keep release workflow manual; do not auto-publish.

## 5. Unverified Items
- Actual GitHub repository rename availability (`habibbrox2/puthibook`) - requires network check and owner approval.
- Whether the updater will treat a renamed repo redirect transparently - requires a live test release.
- Signing certificate status for Windows - not established in this audit.
