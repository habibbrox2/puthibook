# Development Log

Append concise entries for substantial work. Keep this file factual and do not include credentials, personal data, or secrets.

## Entry template

### YYYY-MM-DD - Short title
- Summary:
- Changed areas:
- Decisions:
- Validation: exact commands and PASS / FAIL / BLOCKED status
- Follow-up:

### 2026-12-19 - PR-001: atomic file saves
- Summary: PDF/JSON/image saves now write to a sibling temporary file, fsync it, and rename it over the target. A failed write leaves the previous file untouched.
- Changed areas: `src/atomic-write.js` (new), `src/main.js` (save-pdf, save-json, save-image, save-images), `tests/atomic-write.test.js` (new).
- Decisions: atomic rename instead of direct write; no `.bak` generation because a failed rename preserves the original.
- Validation: `npx jest` 16 suites / 307 tests PASS; `npm run lint` PASS (0 errors, 18 pre-existing warnings).
- Follow-up: PR-002 unsaved-changes guard.

### 2026-12-19 - PR-002: unsaved-changes guards
- Summary: closing the window with unsaved edits now asks Save / Discard / Cancel (main-process close guard backed by renderer dirty reporting); opening another document asks before discarding edits.
- Changed areas: `src/close-guard.js` (new), `src/main.js` (dirty IPC, close guard, save request), `src/preload.js` (`reportDirtyState`, `onRequestSave`, `reportSaveFinished`), `src/renderer.js` (dirty reporting, save result, discard guard), `tests/close-guard.test.js` (new) plus test-harness updates.
- Decisions: the close decision is a pure injected module for testability; save-on-close reuses the normal save flow via IPC with a 60-second safety timeout.
- Validation: `npx jest` 17 suites / 312 tests PASS; `npm run lint` PASS (0 errors, 18 pre-existing warnings).
- Follow-up: PR-003 undo memory budget.

### 2026-12-19 - PR-003: bounded undo history
- Summary: undo history is now a standalone bounded structure with an entry cap and a 256 MB byte budget; the original and current snapshots are protected and a new edit after undo still discards the redo tail.
- Changed areas: `src/undo-history.js` (new), `src/renderer.js` (uses the module), `tests/undo-history.test.js` (new).
- Decisions: correctness over budget - if one document alone exceeds the byte cap, baseline + current are kept and the cap is intentionally exceeded rather than losing undo correctness.
- Validation: `npx jest` 18 suites / 320 tests PASS; `npm run lint` PASS (0 errors, 18 pre-existing warnings).
- Follow-up: PR-004 undo coverage and visible controls.

### 2026-12-19 - PR-004: complete undo coverage and visible controls
- Summary: page reorder and shape/link/redact edits now record undo snapshots through `applyStructuralOp`; Undo/Redo buttons were added to the top bar and wired to the history state. Also fixed a latent race where `cancelDrawTool()` cleared `drawToolState.tool` before the async draw operation read it.
- Changed areas: `src/renderer.js` (`applyPageReorder`, `applyDrawTool`, `bindUi`), `src/index.html` (undo/redo buttons and sprite symbols), `tests/renderer.test.js` (button-state assertions).
- Decisions: reuse `applyStructuralOp` instead of duplicating snapshot logic.
- Validation: `npx jest` 18 suites / 320 tests PASS; `npm run lint` PASS (0 errors, 18 pre-existing warnings).
- Follow-up: PR-005 needs an owner decision (code-signing certificate vs documented accepted risk).

### 2026-12-19 - PR-007: multi-resolution Windows ICO
- Summary: `assets/brand/puthiflow.ico` now embeds the 16/24/32/48/64/128/256 PNGs instead of one 16x16 image, so Windows no longer upscales a tiny bitmap in the taskbar, Alt-Tab, Explorer or the installer.
- Changed areas: `assets/brand/puthiflow.ico`, `scripts/make-ico.mjs` (new reproducible builder), `tests/brand-assets.test.js` (new ICO header regression test), `generate_icon.py` (base image is now the largest; 512 excluded because ICO cannot represent it).
- Decisions: PNG-compressed ICO entries (Vista+); Node builder for reproducibility because the Python path also needs Chrome rasterization.
- Validation: `node scripts/make-ico.mjs`; `npx jest` 19 suites / 322 tests PASS; `npm run lint` PASS (0 errors, 18 pre-existing warnings).
- Follow-up: PR-005/PR-006 remain owner-decision items; next is PR-008.

### 2026-12-19 - PR-008: honest text-overlay wording and rotation/zoom tests
- Summary: the "Edit text" tooltip no longer claims to replace existing text; it now says the replacement is added on top and the original stays. Verified that text detection already passes the real viewport rotation (`renderer.js:3317`) and that `editor-geometry` mapping is the correct inverse for 0/90/180/270, so no coordinate repair was needed. Added the missing 180/270 and non-integer zoom tests.
- Changed areas: `src/index.html` (tooltip), `tests/text-detect.test.js`.
- Decisions: keep overlay behavior (pdf.js cannot rewrite content streams); make the limitation explicit in the UI instead.
- Validation: `npx jest` 19 suites / 324 tests PASS; `npm run lint` PASS (0 errors, 18 pre-existing warnings).
- Follow-up: PR-009 Bangla/mixed fixtures.

### 2026-12-19 - PR-009: Bangla/mixed corpus fixtures and Unicode tests
- Summary: the editor corpus now generates real Bangla Unicode (`09-bangla-unicode.pdf`) and mixed Bangla-English (`11-mixed-bangla-english.pdf`) fixtures with the bundled Noto Sans Bengali through fontkit. Added pure-module tests for Bangla box detection, mixed-line joining and form-value normalization. The Bijoy legacy fixture stays deferred (no font-backed encoding map).
- Changed areas: `scripts/make-editor-corpus.mjs`, `tests/unicode-text.test.js` (new).
- Decisions: fontkit is already a project dependency, so the old "fontkit absent" justification was outdated; pdf-lib still does not shape text, so the fixtures prove the text layer only.
- Validation: `node scripts/make-editor-corpus.mjs` PASS (generated output removed afterwards); `npx jest` 20 suites / 327 tests PASS; `npm run lint` PASS (0 errors, 18 pre-existing warnings).
- Follow-up: PR-010 dead code decision.

### 2026-12-19 - PR-010: remove dead bridge surface and unused imports
- Summary: removed the unused `puthiflow:set-metadata` IPC channel (main + preload), the three unused renderer imports (`addFormField`, `replaceTextContent`, `searchAndRedact`) and the metadata helpers only that handler used. Metadata editing still works through the renderer-side pdf-ops `setMetadata`.
- Changed areas: `src/main.js`, `src/preload.js`, `src/renderer.js`, `tests/main-process.test.js`, `tests/preload.test.js`.
- Decisions: the remaining uncalled pdf-ops exports (watermarks, header/footer, page numbers, `replaceTextContent`, `searchAndRedact`, `addFormField`) are kept as a pure library surface for now - they are not reachable through IPC and have no runtime impact. Removing them is an optional follow-up.
- Validation: `npx jest` 20 suites / 327 tests PASS; `npm run lint` PASS (0 errors, 15 warnings - down from 18).
- Follow-up: PR-011 dependency triage needs an owner decision on upgrades.

### 2026-12-19 - PR-016: documentation drift
- Summary: README now states Electron ^30.5.1 and the real installer output; SECURITY.md supports 1.3.x; PRODUCT.md platform is Windows/Electron; `docs/architecture.md` is filled with verified architecture notes instead of the scaffold.
- Changed areas: `README.md`, `SECURITY.md`, `PRODUCT.md`, `docs/architecture.md`.
- Validation: documentation-only change reviewed with `git diff`; no runtime tests required.
- Follow-up: PR-012 shortcut consistency.

### 2026-12-19 - PR-012: Ctrl+B/I/U toggle real formatting
- Summary: Ctrl+B/I/U now toggle bold/italic/underline through `toggleFreetextFormat` instead of moving focus to the font, size and colour controls; added a regression test that asserts focus does not move.
- Changed areas: `src/renderer.js` (`handleShortcut`), `tests/renderer.test.js`.
- Decisions: shortcut precedence is unchanged, so Ctrl+I still means italic and the Images-to-PDF hint on that key remains shadowed (pre-existing conflict, documented here).
- Validation: `npx jest` 20 suites / 328 tests PASS; `npm run lint` PASS (0 errors, 15 warnings).
- Follow-up: PR-013 metadata discoverability.

### 2026-12-19 - PR-022: validate external URLs before opening
- Summary: `shell.openExternal` is now only reachable with a plain HTTPS URL (no userinfo, no control characters, no other schemes) through the pure `parseExternalUrl` helper.
- Changed areas: `src/external-url.js` (new), `src/main.js` (window-open and navigation handlers), `tests/external-url.test.js` (new).
- Decisions: http links are no longer handed to the OS browser; this narrows the exfiltration vector from a compromised renderer.
- Validation: `npx jest` 21 suites / 332 tests PASS; `npm run lint` PASS (0 errors, 15 warnings).
- Follow-up: PR-024 workflow permissions.

### 2026-12-19 - PR-013: metadata editor reachable from the UI
- Summary: "Document propertiesâ€¦" was added to the existing Pages menu (enabled with the other structural editor actions), so metadata no longer requires knowing Ctrl+Shift+M.
- Changed areas: `src/index.html` (menu item), `src/renderer.js` (element binding, enable list, click handler), `tests/renderer.test.js`.
- Decisions: reused the existing menu and modal; no new menu or tool.
- Validation: `npx jest` 21 suites / 333 tests PASS; `npm run lint` PASS (0 errors, 15 warnings).
- Follow-up: PR-020 save fallback error path.

### 2026-12-20 - Edit-text zone boxes aligned to glyph lines
- Summary: the "Edit text" tool drew every detected text-zone box one font-height below its line because `textBoxForItem` negated the viewport-transformed up axis. Boxes are now built from the baseline toward the glyph tops, so outlines cover the text and click hit-testing selects the line under the cursor.
- Changed areas: `src/text-detect.js` (`textBoxForItem`), `tests/text-detect.test.js` (realistic y-flipped viewport fixtures plus 0/90/180/270 and vertical-item regressions), `tests/unicode-text.test.js` (fixture transform), `tests/renderer.test.js` (fixture transforms; asserts the freeText overlay baseline offset).
- Decisions: keep the baseline-anchored freeText overlay behavior; only the box direction was wrong. Rotated-page overlay anchor/font size (`src/renderer.js` `confirmTextOverlay`) remains a pre-existing limitation for 90/180/270 pages, tracked as follow-up.
- Validation: `npx jest --silent` 21 suites / 336 tests PASS; `npx eslint src/text-detect.js tests/text-detect.test.js tests/unicode-text.test.js tests/renderer.test.js` PASS (0 errors/warnings); real `test.pdf` pdf.js check confirmed boxes span their glyph lines and hit-testing resolves the line.
- Follow-up: derive overlay anchor corner and font size from the hit box angle for pages with `/Rotate` 90/180/270.

### 2026-12-20 - Multiple Insert Image queue
- Summary: the Image tool now uses a multi-select dialog without requiring Shift, queues every chosen image, and advances to the next image only after the current stamp is confirmed and `addImageStamp` succeeds. Cancel/Esc aborts the remaining batch; failed inserts disarm placement; View mode/document close cannot resurrect a queued batch; internal reload cancels preserve the queue and result "All N images added" at the end.
- Changed areas: `src/renderer.js` (image picker/queue/placement/editor/load paths), `src/index.html` (tool tooltip), `tests/renderer.test.js` (`describe("image stamp insertion")`, 5 tests).
- Decisions: expose an internal `{silent:true}` cancel so reloads do not show a user-facing cancel; guard placement with document + Editor-mode checks after async reads and confirms.
- Validation: `npx jest --silent` 21 suites / 341 tests PASS; `npx eslint src/renderer.js tests/renderer.test.js` PASS (0 errors, 7 pre-existing warnings). Independent re-review verdict: APPROVE.
- Follow-up: none.

### 2026-12-20 - Acrobat-style content editing tools
- Summary: Editor sidebar now groups Content editing tools and adds working Add bookmark (PDF outlines), Attach file (embedded `/Names /EmbeddedFiles`), and Export file (save dialog) actions. Edit text supports multiple overlays per page and selecting an edited line again offers Update/Remove in place. Text formatting (font, size, color, bold, italic, underline, strikethrough, alignment, background) is unified into one panel used by Add text, Note and replacement overlays.
- Changed areas: `src/index.html` (sidebar sections, new buttons/icons, unified text formatting panel), `src/renderer.js` (bookmark/attach/export flows, `textDetectState.edits` update/remove, shared formatting CSS/state), `src/pdf-ops.js` (`addBookmark`, `attachFileToPdf`), `src/main.js` + `src/preload.js` (`puthiflow:choose-attachment`, 50 MB limit), `scripts/pdf-ops-verify.mjs`, `tests/pdf-ops.test.js`, `tests/renderer.test.js`, `tests/preload.test.js`, `tests/main-process.test.js`.
- Decisions: bookmarks and attachments are written as real PDF objects via pdf-lib so other readers see them; attachments are selected only through a main-process dialog over trusted IPC; text formatting beyond pdf.js' size/color uses session-level CSS/inline styling (pdf.js FreeText serialization limitation noted as follow-up).
- Validation: `npx jest --runInBand --silent` 21 suites / 351 tests PASS; `npx eslint src/renderer.js src/pdf-ops.js src/main.js src/preload.js tests/renderer.test.js tests/preload.test.js tests/main-process.test.js tests/pdf-ops.test.js scripts/pdf-ops-verify.mjs` PASS (0 errors, 12 pre-existing warnings); `npm run lint -- --quiet` PASS; `node scripts/pdf-ops-verify.mjs` PASS (all checks); `node scripts/pdf-verify.mjs` PASS; `git diff --check` PASS.
- Follow-up: independent Review-Debugger review returned no Critical/High findings; fixed the malformed-/Outlines /Count lookup (Low) and the misleading Edit text label (Low). Medium follow-up: after a structural-op reload, prior freeText overlays are not re-indexed into `textDetectState.edits`, so editing the same line again can add a duplicate overlay; re-index existing FreeText annotations or preserve editor references. Other follow-ups: persist rich-text style attributes beyond pdf.js annotation support and add true edit-link/bookmark editing.

### 2026-12-20 - Android Add image keeps original/natural size
- Summary: Android's Add image no longer forces a third-of-page-width rectangle. It asks the engine to place the picture with no `rect` (natural size from embedded DPI, 72 dpi fallback, shrunk only when larger than 80% of the page), then moves the same-size box to the tapped point clamped inside the page. The picture remains resizable/movable in Edit PDF.
- Changed areas: `puthiflow-android/android/app/src/main/java/io/github/artcraftandroid/pdfcraft/ui/AppViewModel.kt` (`addImage`), new `.../ui/viewer/ImagePlacement.kt`, new `.../src/test/.../ui/ImagePlacementTest.kt`.
- Decisions: let the Rust engine own natural-size/DPI computation; Android only recentres the returned box with `content_update` (if that second call fails, the image stays centred at natural size).
- Validation: pure helper compiled with cached Kotlin 2.1.21 compiler + JUnit 4.13.2, `ImagePlacementTest` 4/4 PASS; `git diff --check -- puthiflow-android` PASS. Full Android Gradle build/test BLOCKED locally: Android NDK 29.0.14206865 is not installed and no Rust Android build cache exists (`cargoBuild*`/`uniffiBindgen*` required).
- Follow-up: add `ImagePlacement`/`AppViewModel` tests to Android CI when an Android test runner is available; consider integrating point placement into one tool call to avoid two undo steps.

### 2026-12-20 - Unified production release (Windows + Android in parallel)
- Summary: merged the standalone Android release workflow into `production-release.yml` and removed `android-release.yml`. The release commit now also aligns Android `gradle.properties` version/versionCode; the Android APK job runs in parallel with the Windows portable and installer jobs; the publish job validates and uploads signed arm64-v8a/armeabi-v7a APKs alongside the Windows assets and checksums. Updated `puthiflow-android/README.md` to the PuthiFlow banner/name and current repo links.
- Changed areas: `.github/workflows/production-release.yml`; removed `.github/workflows/android-release.yml`; `README.md`, `puthiflow-android/README.md`, `docs/architecture.md`, `docs/README.md`, `docs/release-branch-protection.md`, `docs/decisions/20261220-unified-production-release.md`.
- Decisions: keep a single manual main-only release entry point; require release signing secrets and fail rather than ship a debug-signed APK; keep existing per-platform CI workflows.
- Validation: YAML parse PASS for all workflows; all Linux bash steps `bash -n` PASS; Android version bump helper tested against gradle versionCode formula (1.3.5, 1.3.6, prerelease) PASS; `npm run lint -- --quiet` PASS; `npx jest --runInBand --silent` 21 suites / 351 tests PASS; `git diff --check` PASS. Independent reviewer/tester subagents BLOCKED by provider free-usage limit; checks were run locally.
- Follow-up: configure Android signing repository secrets (`PDFCRAFT_KEYSTORE_BASE64`, `PDFCRAFT_KEYSTORE_PASSWORD`, `PDFCRAFT_KEY_ALIAS`, `PDFCRAFT_KEY_PASSWORD`) before dispatching a production release; remove or archive the legacy nested `puthiflow-android/.github/workflows/release.yml` if it is no longer needed; recapture old branding screenshots referenced by `puthiflow-android/README.md` after the app icon/demo PDF are rebranded.

### 2026-12-20 - Android launcher and store icons updated to PuthiFlow mark
- Summary: replaced the Android app's PdfCraft launcher icon source with a transparent-background PuthiFlow mark rendered from the canonical `assets/brand/puthiflow-mark.svg`. The Gradle resource task now packages `app-icon/puthiflow/puthiflow-mark-512.png` as `drawable-nodpi/ic_launcher_tile.png` (adaptive launcher icon and home header), adaptive background changed to PuthiFlow Indigo 800 `#0F1F4A`, and the Fastlane store icon was updated to the same 512 px PuthiFlow mark.
- Changed areas: `puthiflow-android/android/app/build.gradle.kts`, `puthiflow-android/android/app/src/main/res/mipmap-anydpi/ic_launcher.xml`, `puthiflow-android/android/app/src/main/res/values/themes.xml`, new `puthiflow-android/assets/app-icon/puthiflow/puthiflow-mark-512.png` + `README.md`, `puthiflow-android/fastlane/metadata/android/en-US/images/icon.png`, mobile-integration docs.
- Decisions: keep the upstream PdfCraft asset folder intact for attribution/history; add a separate PuthiFlow icon asset and reference it from Gradle. Notification icon `ic_stat_read_aloud` was already a PuthiFlow-drawn speaker vector and remains unchanged.
- Validation: XML parse PASS; PNG 512x512 RGBA with transparent corners PASS; Gradle `:app:pdfcraftResourcesDebug` PASS (generated `drawable-nodpi/ic_launcher_tile.png` hash matches the new PuthiFlow icon); old launcher source reference removed PASS; `git diff --check` PASS. Full Android APK build not run locally (CI `Android Build` will verify after push).
- Follow-up: recapture `puthiflow-android/README.md` feature screenshots (old home screenshots still show the previous PdfCraft icon/UI), and push/run Android Build when committing.

### 2026-12-21 - Engineering tooling: Playwright, axe-core, OSV-Scanner
- Summary: audited the repository and the requested GitHub tool list; added Electron E2E testing with Playwright, automated axe-core accessibility checks, and OSV-Scanner dependency vulnerability scanning. The E2E run found and this change fixes an aria-label/visible-text mismatch on the mode toggle and seven WCAG AA contrast failures (new accessible `--pf-primary-text`/`--pf-primary-solid` tokens; brand accent kept for decorative use).
- Changed areas: `package.json`/`package-lock.json` (devDeps `@playwright/test`, `axe-core`; scripts `test:e2e`, `tools:osv`, `security:deps`), new `playwright.config.js`, new `tests/e2e/app.smoke.spec.js`, new `scripts/install-osv-scanner.ps1`, `.gitignore`, `.github/workflows/ci-cd.yml` (Electron E2E job), `src/index.html` + `src/renderer.js` (accessibility fixes), new `docs/engineering/GITHUB_TOOLING_AUDIT.md`, `docs/engineering/TOOLING_INTEGRATION.md`, `docs/security/ELECTRON_SECURITY_REVIEW.md`, `docs/testing/TESTING_GUIDE.md`.
- Decisions: kept Jest (no Vitest), rejected Tailwind/Radix/shadcn/React Aria because the shipped renderer is vanilla JS without a build step; `@axe-core/playwright` rejected as Electron-incompatible; OSV-Scanner is a gitignored standalone binary (checksum-verified) rather than a global install; OSV is advisory in CI until the 200 lockfile advisories (45 for Electron 30.5.1) are triaged.
- Validation: `npm run test:e2e` 1 passed (Electron launch, axe no critical/serious violations, sample PDF canvas rendered); `npm test` 21 suites / 351 tests PASS; `npm run lint -- --quiet` PASS; `osv-scanner` 2.8.0 scan executed (200 advisories reported); `git diff --check` PASS.
- Follow-up: upgrade Electron from EOL 30.5.1; add Gitleaks and Semgrep to CI; recapture old Android screenshots in `puthiflow-android/README.md`.

### 2026-12-21 - PuthiBook rebrand foundation (audit + brand assets)
- Summary: Completed the PuthiFlow -> PuthiBook discovery phase: full repository audit, branding inventory, Windows UX/Android/release audits, migration compatibility plan with rollback, brand guidelines, Windows design system and UX spec, GitHub tool evaluation, and a consolidated implementation roadmap. Authored original PuthiBook vector masters (mark, app icon, Android adaptive layers, monochrome) and a validated raster pipeline producing PNG families, a 7-resolution Windows ICO and Android mipmap assets.
- Changed areas: docs/audit/* (6 new), docs/branding/* (2 new), docs/design/* (2 new), docs/engineering/PUTHIBOOK_TOOL_EVALUATION.md, docs/roadmap/PUTHIBOOK_IMPLEMENTATION_ROADMAP.md, assets/brand/puthibook/* (new), puthiflow-android/android/app/src/main/res/mipmap-*/ (new launcher layers, untracked), scripts/generate-puthibook-assets.py (new).
- Decisions: keep Android applicationId/namespace and PDF Craft attribution for update and license compatibility; do not rename the GitHub repo, change appId, or touch signing without owner approval; SVG masters are the source of truth (AI image models were unavailable - both OpenCode API image models failed on an empty billing balance).
- Validation: `python scripts/generate-puthibook-assets.py` PASS (icon PNGs 16-512, mark PNGs 16-512, ICO contains 16/24/32/48/64/128/256); no code tests run yet because no source code changed.
- Follow-up: renderer brand strings, theme repair, adaptive icon wiring, then identity migration per the roadmap approval gates.

### 2026-12-21 - PuthiBook A3 canonical mark + theme repair (R15-R17)
- Summary: Owner selected Concept A3 as the canonical mark. Rebuilt puthibook-mark.svg, puthibook-icon.svg, adaptive foreground, monochrome and all four wordmark SVGs in A3 geometry and regenerated every raster (PNG families, ICO, Android mipmaps). Added attribute-driven theming so the manual light/dark toggle wins over the OS media query, and replaced 10 hard-coded white chrome surfaces with var(--surface) in src/index.html. Added tests/puthibook-assets.test.js validating masters, PNG signatures, ICO frames and Android layers.
- Changed areas: assets/brand/puthibook/* (masters, wordmarks, regenerated rasters), src/index.html (data-theme blocks, surface vars), tests/puthibook-assets.test.js (new), docs/branding/PUTHIBOOK_BRAND_GUIDELINES.md (section 2.1), docs/roadmap/PUTHIBOOK_IMPLEMENTATION_ROADMAP.md.
- Decisions: A3 geometry is canonical (bent-sheet A retired to concepts/); wordmark text stays live <text> pending Inkscape outlining; thumbnail canvas, signature canvas and stamp handle intentionally remain white.
- Validation: `python scripts/generate-puthibook-assets.py` PASS; `npx jest` 22 suites / 370 tests PASS; ESLint 0 errors.
- Follow-up: R18 IPC/storage-key migration, then R19-R23 identity migration and UI restyle stages (approval gates R24+ unchanged).

### 2026-12-21 - PuthiBook identity migration R18-R25, R28
- Summary: Owner approved the previously gated identity changes. Migrated all IPC channels to puthibook:* with a legacy puthiflowApi alias and theme-key/global fallbacks; renamed Windows shell verbs to PuthiBook.* with legacy key cleanup at startup and installer uninstall; updated package/forge installer metadata, appId (com.puthibook.app) and workflow artifact names to PuthiBook; added first-run user-data migration from the legacy PuthiFlow profile; applied conservative Stage-B CSS polish; changed Android applicationId to io.github.puthibook.pdfcraft.
- Changed areas: src/*.js (channels, aliases, shell, user-data migration), src/index.html (theme token + CSS polish), tests/* (renames + new migration tests), package.json, forge.config.js, build/installer.nsh, .github/workflows/*.yml, puthiflow-android/android/app/build.gradle.kts, docs/roadmap/PUTHIBOOK_IMPLEMENTATION_ROADMAP.md.
- Decisions: puthiflowApi and legacy theme keys are retained one release for rollback; PDFCRAFT_* signing secret names and the puthiflow-android/ source path are retained; Android applicationId change intentionally starts a new app identity (new Play listing and separate install) - old installs keep their own updates.
- Validation: `npx jest` 23 suites / 381 tests PASS; ESLint 0 errors (17 pre-existing warnings); asset generator PASS (earlier this session).
- Follow-up: execute the remote GitHub repo rename and any release only in the shared primary session (fork-safe); Windows code signing needs an owner-provided certificate; R26/R27 feature-state work (tabs, recents) remains a separate approved plan.

### 2026-12-21 - PuthiBook final verification (pre-release, fork-safe)
- Summary: Verified the complete uncommitted PuthiBook change set before any external action. No remote rename, tag, commit, or release was performed from this fork.
- Changed areas: docs/development-log.md (this entry only).
- Decisions: Android gradle version 1.3.4 vs package 1.3.0 is pre-existing committed state; the manual release workflow realigns both via write_android_version, so it was left untouched. External repo rename and release are reserved for the primary session per owner decision.
- Validation: `npx jest` 23 suites / 381 tests PASS; `npx eslint src tests docs/legacy/Toolbar.unused.js` 0 errors (17 warnings); `python scripts/generate-puthibook-assets.py` PASS; `npm run dist` PASS (installer/PuthiBook-Setup-1.3.0.exe, .blockmap, latest.yml with PuthiBook path); `npx playwright test` 1 E2E PASS (launch, axe accessibility scan, sample PDF open).
- Follow-up: primary session should commit/merge, rename the GitHub repo, then run the manual production-release workflow with owner approval.

### 2026-12-21 - PuthiBook identity migration complete; review fixes
- Summary: Owner-approved identity migration landed in the working tree: IPC channels puthibook:*, puthibookApi bridge with legacy puthiflowApi alias, Windows shell verbs PuthiBook.* with legacy cleanup, installer metadata/appId (com.puthibook.app), workflow artifacts renamed, Android applicationId io.github.puthibook.pdfcraft (new identity by design), first-run user-data migration. Independent review found no critical issues; fixed before commit: NSIS PuthiBook cleanup moved from customInstall to customUnInstall (28+28 keys) with macro-scoped test; legacy shell verbs now removed also when disabling integration (test updated to 83 deletes); Android strings rebranded across 8 locales (198 replacements) plus Pictures/PuthiBook export folder and read-aloud title; topbar tagline and empty-state logo sizing corrected; package-lock name synced.
- Changed areas: src/* (main, preload, renderer, branding, shell-integration, updater, user-data-migration), build/installer.nsh, package.json/package-lock.json, forge.config.js, .github/workflows/*, puthiflow-android/* (strings, themes, mipmaps, gradle), assets/brand/puthibook/*, tests/* (23 suites), docs/*.
- Decisions: updater publish config already points at repo "puthibook" — valid only once the GitHub rename lands in the same session (sequenced before the production dispatch); Android PDFCRAFT_* signing secrets and puthiflow-android/ path retained; puthiflowApi/theme-key fallbacks retained one release for rollback.
- Validation: `npx jest` 23 suites / 381 tests PASS; `npx eslint src tests` 0 errors (15 warnings); `python scripts/generate-puthibook-assets.py` PASS; secret scan of diff clean; independent read-only review (no critical; 2 high fixed, updater-feed high resolved by rename sequencing).
- Follow-up: merge to main, push, rename GitHub repo to puthibook, dispatch production-release (minor, full release, protections confirmed). Windows code signing remains BLOCKED (no certificate).

### 2026-12-21 - Repository description and living documents updated for PuthiBook
- Summary: GitHub repository renamed to habibbrox2/puthibook (old URL redirects); repository description set to the PuthiBook workspace line with topics (android, electron, kotlin, pdf, pdf-editor, rust, windows). Living documents swept from PuthiFlow to PuthiBook (99 replacements across 21 files: README, PRODUCT, DESIGN, CONTRIBUTING, SECURITY, docs/architecture, release-branch-protection, editor specs, engineering docs, test strategy, PDF roadmap, Android README, issue templates); tagline changed to "Read. Create. Organize."; README hero and brand-asset table now point at assets/brand/puthibook/ wordmarks; CHANGELOG gained an Unreleased rename entry (history preserved).
- Changed areas: README.md, CHANGELOG.md, CONTRIBUTING.md, PRODUCT.md, DESIGN.md, SECURITY.md, docs/* (living subset), puthiflow-android/README.md, assets/brand/BRAND_GUIDELINES.md (superseded banner), .github/ISSUE_TEMPLATE/*; GitHub repo metadata via API.
- Decisions: historical records (audit reports, dev-log history, mobile-integration upstream docs, old CHANGELOG entries) intentionally keep the PuthiFlow name; puthiflow-android/ directory path retained; contact@puthiflow.app emails left unchanged until a puthibook.app mailbox is verified.
- Validation: `git grep PuthiFlow` on living docs returns only CHANGELOG history/new-entry mentions; production release run 50705833921 completed success (PuthiBook v1.4.0 published) before this docs push.
- Follow-up: verify/create puthibook.app mailbox before changing SECURITY/CONTRIBUTING contact emails; consider renaming PUTHIFLOW_* historical doc filenames in a separate link-updating pass.

### 2026-12-22 - Windows audit remediation + Android workspace rename
- Summary: (a) Release safety: production-release.yml now scopes permissions (contents: read by default, write only in prepare-release/publish), sets persist-credentials: false on every checkout, gates build jobs behind new lint/test/e2e-windows jobs on the release SHA, and adds an installer-smoke job with a fail-closed previous-release lookup (gh api, SHA-256 digest verification). New scripts/installer-smoke.ps1 derives the expected registry state from src/shell-integration.js builders and covers fresh install, verb repair, uninstall cleanup and upgrade. (b) Memory: save-pdf is bounded (512 MB), OCR rasterisation/recognition and bulk PNG export now run in 100-page chunks written before the next chunk, OCR pre-checks the page cap. (c) Android workspace: puthiflow-android/ renamed to android/ and every active path reference updated (workflows, asset generator, tests, docs); root README now documents the hybrid Windows+Android architecture. (d) Theme system wired: branding-init.js loads pre-paint from index.html, #btn-theme toggle added (new pf-theme icon), renderer applies/persists the theme. (e) Release version merge-back: for stable releases the publish job fast-forwards main to the verified release commit (prereleases excluded; non-fast-forward races warn instead of failing).
- Changed areas: .github/workflows/production-release.yml, .github/workflows/android-build.yml, scripts/installer-smoke.ps1 (new), src/main.js, src/renderer.js, src/index.html, tests/renderer.test.js, tests/puthibook-assets.test.js, README.md, docs/architecture.md, docs/README.md, docs/release-branch-protection.md, docs/decisions/20261222-release-version-merge-back.md (new), docs/roadmap/PUTHIBOOK_IMPLEMENTATION_ROADMAP.md, android/ (renamed from puthiflow-android/).
- Decisions: main is fast-forwarded to stable release commits so package.json never lags the latest tag (ADR 20261222); prerelease versions stay off main; Android subproject metadata (README, LICENSE-*, legacy .github workflows) stays inside android/ because moving the legacy tag-triggered release workflow to the repo root would activate a second release pipeline.
- Validation: `npm run lint` 0 errors / 18 pre-existing warnings; `npx jest` 23 suites / 385 tests PASS; workflow YAML parsed with js-yaml PASS; installer-smoke.ps1 syntax PASS (PowerShell 7.4.6 parser). Installer smoke runtime BLOCKED locally (needs a built NSIS installer and a real Windows install cycle); its registry helpers were only partially exercised because `reg.exe import` spawned from Node does not write HKCU in this sandbox. Independent subagent review BLOCKED (provider free-usage limit); self-reviewed diff only, so treat the review gate as NOT RUN until an independent reviewer is available.
- Follow-up: run the installer smoke on a Windows release candidate; rename the PDFCRAFT_* Android signing secrets; dispatch a production release with owner approval so the merge-back runs for real; theme CSS coverage for every panel is still partial (only existing data-theme rules).
