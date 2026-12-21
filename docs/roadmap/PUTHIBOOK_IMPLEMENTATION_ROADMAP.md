# PuthiBook Implementation Roadmap

**Date:** December 21, 2026
**Branch:** `feat/engineering-tooling` (main is protected; nothing here is committed or pushed)
**Principle:** rank by risk x dependency; never remove a feature; approval gates for destructive migrations.

---

## 1. Status Board

### DONE in this pass (uncommitted, working tree)
| ID | Item | Evidence |
|---|---|---|
| R0 | Repository re-audit and baseline | `docs/audit/PUTHIBOOK_FULL_AUDIT.md` |
| R1 | Branding inventory | `docs/audit/PUTHIBOOK_BRANDING_AUDIT.md` |
| R2 | Windows UX audit | `docs/audit/PUTHIBOOK_WINDOWS_UX_AUDIT.md` |
| R3 | Android audit | `docs/audit/PUTHIBOOK_ANDROID_AUDIT.md` |
| R4 | Migration compatibility + rollback | `docs/audit/PUTHIBOOK_MIGRATION_COMPATIBILITY.md` |
| R5 | Release audit | `docs/audit/PUTHIBOOK_RELEASE_AUDIT.md` |
| R6 | Brand guidelines + asset spec | `docs/branding/` |
| R7 | Windows design system + UX spec | `docs/design/` |
| R8 | Tool evaluation | `docs/engineering/PUTHIBOOK_TOOL_EVALUATION.md` |
| R9 | Name collision spot check | Brand guidelines section 8 |
| R10 | Original SVG masters (mark, icon, adaptive, mono) | `assets/brand/puthibook/` |
| R11 | Raster pipeline + validation (PNG families, 7-size ICO, Android mipmaps) | `scripts/generate-puthibook-assets.py` - all checks pass |
| R12 | Renderer/display brand strings (HTML title, topbar, splash, updater messages, window title) | 17 guarded replacements; Jest 21 suites / 351 tests PASS; ESLint 0 errors |
| R13 | Favicon + splash now use the PuthiBook mark | `src/index.html` |
| R14 | Android adaptive icon wired to PuthiBook layers; launcher label PuthiBook; background color #0B1B3A; foreground scaled to the 66dp safe zone | `mipmap-anydpi/ic_launcher.xml`, `values/strings.xml`, `values/themes.xml`, regenerated mipmaps |
| R15 | PuthiBook asset validation test (SVG masters, PNG families, ICO frames, Android layers) | `tests/puthibook-assets.test.js` - Jest 22 suites / 370 tests PASS |
| R16 | Attribute-driven dark theme (`[data-theme]` wins over OS media query); 10 hard-coded `#fff` chrome surfaces replaced with `var(--surface)` (thumbnail/signature canvas and stamp handle kept white) | `src/index.html` - Jest + ESLint PASS |
| R17 | Wordmark SVGs (horizontal/vertical, light/dark) using the canonical mark | `assets/brand/puthibook/puthibook-wordmark-*.svg` (live text - outline before production) |
| R17b | Concept A3 promoted to canonical mark (owner-selected): masters, wordmarks, adaptive foreground and monochrome rebuilt in A3 geometry; all rasters regenerated; brand guidelines section 2.1 updated | `assets/brand/puthibook/puthibook-mark.svg`, `puthibook-icon.svg`, generator PASS |
| R18 | Internal identity migration: `puthibook:*` channels + `puthibookApi` bridge (legacy `puthiflowApi` alias kept); theme key/global migration with legacy fallback | Jest 23 suites / 381 tests PASS |
| R19 | Windows shell integration renamed to `PuthiBook.*`; legacy `PuthiFlow.*` keys deleted on enable; installer.nsh removes both brands' keys | `src/shell-integration.js`, `src/main.js`, `build/installer.nsh`, tests PASS |
| R20 | Installer metadata: productName, publisher, shortcuts, artifact names, ICO paths, publish repo | `package.json`, `forge.config.js` |
| R21 | GitHub workflow artifact/title names -> PuthiBook (repo paths and PDFCRAFT_* secrets retained) | `.github/workflows/*.yml` |
| R22 | First-run user-data migration module + tests; wired before window creation | `src/user-data-migration.js`, `tests/user-data-migration.test.js` |
| R23 | Conservative Stage-B CSS polish (tokens, focus rings, elevation) - no new controls | `src/index.html` |
| R24 | appId + AppUserModelID -> `com.puthibook.app` (owner-approved) | `package.json`, `src/main.js` |
| R25 | GitHub repo references -> `puthibook` in config/workflows (owner-approved; remote rename pending) | `package.json`, `.github/workflows/` |
| R28 | Android applicationId -> `io.github.puthibook.pdfcraft` (owner-approved; new Play listing required - signing continuity broken by design) | `puthiflow-android/android/app/build.gradle.kts` |

### NEXT - low risk, no approval needed
| ID | Item | Depends on |
|---|---|---|
| R12 | Renderer brand strings (HTML title, topbar name, About, updater messages) | R10 |
| R13 | Favicon + splash to PuthiBook mark | R12 |
| R14 | Wire Android adaptive icon XML to new layers; set label | R11 |
| R15 | Rename `assets/brand/puthibook` references in tests + add asset validation test | R12 |
| R16 | Attribute-driven dark theme fix + remove hard-coded `#fff` surfaces (Stage A) | R2 |
| R17 | Wordmark SVGs (horizontal/vertical, light/dark) | R10 |

### MEDIUM risk - implement with tests
| ID | Item | Depends on |
|---|---|---|
| R18 | `puthibook:*` IPC channel and storage-key migration (preload + renderer + tests together) | R12 |
| R19 | Shell integration rename (`PuthiBook.*` verbs + registry key + installer cleanup of old keys) | R5 |
| R20 | Installer metadata (productName, shortcuts, artifact names, ICO paths) | R5 |
| R21 | GitHub workflow artifact renames | R20 |
| R22 | Settings/user-data copy migration (M1-M2) | R18 |
| R23 | Toolbar/panel/dialog restyle (Stage B) | R16 |

### HIGH risk - approval gate required
| ID | Item | Gate |
|---|---|---|
| R24 | `appId` / AppUserModelID change `com.puthiflow.app` -> `com.puthibook.app` | Owner approval + simulated upgrade test |
| R25 | GitHub repository rename `puthiflow` -> `puthibook` | Owner approval + name availability verified |
| R26 | Multi-document tabs (Stage D) | Feature state refactor plan approved |
| R27 | Recent/pinned documents dashboard | R26 state model |
| R28 | Android `applicationId` change | Explicitly NOT recommended; only with store plan |
| R29 | Windows code signing | Owner decision (certificate/budget) |

### RETAINED for compatibility (documented, not debt to "fix")
- Android namespace `io.github.artcraftandroid.pdfcraft` + PDF Craft attribution.
- Android applicationId `io.github.puthiflow.pdfcraft`.
- `PDFCRAFT_*` CI secret names.
- Existing GitHub repo URL until rename approval.

## 2. Dependency Graph (critical path)

```
R10/R11 (assets) -> R12/R13 (display branding) -> R15 (tests)
R12 -> R18 (IPC/storage) -> R22 (settings migration)
R19/R20 -> R21 (workflows) -> release rehearsal
R16 -> R23 (UI restyle) -> C-stage polish -> R26 (tabs) -> R27 (recents)
R24 and R25 are terminal gates requiring explicit approval.
```

## 3. Verification Gates

After every stage:
1. `npm test` (Jest) - PASS required.
2. `npm run lint` - no new errors.
3. Playwright E2E + axe-core scan where the UI changed.
4. Asset pipeline: `python scripts/generate-puthibook-assets.py` - validation PASS.
5. Manual smoke: launch the app, open a PDF, edit, save, reopen.

## 4. Rollback Checkpoints

- The working tree is uncommitted; `git stash`/branch restore is the checkpoint.
- Before R19/R20: tag or branch a known-good build.
- Before R24: export HKCU registry keys and `%APPDATA%` folder as documented in the migration manifest.
- The old installer stays archived for one release cycle.

## 5. Explicitly Out of Scope Until Approval

- Publishing releases, merging to main, pushing.
- Renaming the GitHub repository.
- Changing Android applicationId or signing.
- Replacing the PDF engine.
- Upgrading Electron/React/Node majors.
