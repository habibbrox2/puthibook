# PuthiFlow Editing Improvement Plan

- **Date:** 2026-12-19
- **Basis:** `docs/audits/production-readiness-audit.md` (same date, branch `ui/ux/design-system-audit-2026` @ `0a8f4ac5`)
- **Scope rule:** improve existing features only. No new PDF tools, AI, OCR capabilities, cloud or collaboration.
- **Status:** proposal only - no source change is made until the owner approves.

Priority definitions: **P0** data integrity / security / document corruption / critical
editing failure; **P1** editing correctness, selection, undo/redo, save-reopen, memory;
**P2** existing UX, accessibility, consistency, non-critical performance.

Effort: S < 1 h, M 1-4 h, L 1-2 days, XL > 2 days (needs its own plan).

---

## P0 - Data integrity and security

### PR-001 - Non-atomic PDF save can destroy the last valid document
- **Feature:** Save / Save As / export (all file writes)
- **Severity:** P0 (High)
- **Evidence:** `fs.writeFileSync(target, buf)` writes directly over the target; the save dialog defaults to the currently opened file.
- **File refs:** `src/main.js:498-511` (save-pdf), `:513-533` (save-json), `:767-781` (save-image), `:783-815` (save-images)
- **Reproduction:** open a PDF, edit it, press Ctrl+S and accept the same path, then simulate an interrupted/failed write (locked file, disk full, process kill during write). The original can be left truncated/partial.
- **Root cause:** no write-to-temp + fsync + rename, and no backup of the overwritten file.
- **Proposed correction:** write to a sibling temp file, `fsync`, then `rename` over the target; on failure delete the temp and keep the original. Optionally keep a one-generation backup for overwrite saves. Return the real path only after success.
- **Regression risk:** Medium - file-permission and cross-device rename edge cases on Windows; must keep dialog-cancel semantics.
- **Required tests:** unit tests with a mocked fs for success/failure/cancel; integration test that a failed write leaves the original bytes intact; save→reopen consistency.
- **Dependencies:** none.
- **Estimated effort:** M

### PR-002 - Unsaved edits are silently lost on window close or document replacement
- **Feature:** dirty-state / document lifecycle
- **Severity:** P0 (High)
- **Evidence:** `state.dirty` has exactly one consumer (mode switch). No `beforeunload` in the renderer; the main process has no `close` guard.
- **File refs:** `src/renderer.js:5065` (only `isDirty` use), `src/renderer.js:926-971` (`destroyCurrentDocument`), `:977-1051` (`loadPdfFromArrayBuffer`), `src/main.js:461-464,862-868`
- **Reproduction:** open a PDF, rotate a page or place an image stamp (dirty), then open another PDF or close the window. The edit is discarded without a prompt.
- **Root cause:** dirty tracking exists for the UI dot only; no confirmation flow outside `mode-controller.js:41-52`.
- **Proposed correction:** add a single `confirmDiscardChanges()` helper used by (a) window close in main via IPC handshake, (b) opening/replacing a document, (c) app quit; keep the existing mode-switch confirm.
- **Regression risk:** Medium - a bad close handler can block quitting; must fail open on errors and never loop.
- **Required tests:** renderer tests for confirm/deny on open-replace; main-process test for close cancellation; manual Windows check.
- **Dependencies:** none.
- **Estimated effort:** M

## P1 - Editing correctness, undo/redo, memory, supply chain

### PR-003 - Undo history has no memory budget
- **Feature:** Undo/Redo
- **Severity:** P1 (High)
- **Evidence:** each snapshot is a full PDF copy; 20 snapshots + original; no byte accounting.
- **File refs:** `src/renderer.js:100-137`
- **Reproduction:** open a large PDF (e.g. 100 MB), perform 10 structural edits, observe renderer memory growth proportional to document size × snapshots.
- **Root cause:** count-based limit only.
- **Proposed correction:** add an explicit byte budget (e.g. 256 MB configurable) with oldest-first eviction while always keeping the original and the current index consistent; recompute `index` after eviction; expose the budget as a constant. Correctness first: never evict the current or original snapshot.
- **Regression risk:** Medium - index shifting can break undo/redo ordering; must be covered by state-transition tests.
- **Required tests:** unit tests for record/undo/redo/evict/redo-tail invalidation/reset; large-bytes simulation with fake buffers.
- **Dependencies:** none (PR-004 reuses the same tests).
- **Estimated effort:** M

### PR-004 - Incomplete undo coverage and no visible Undo/Redo controls
- **Feature:** Undo/Redo, page reorder, draw tools
- **Severity:** P1 (High)
- **Evidence:** `applyPageReorder` and `applyDrawTool` reload edited bytes with `keepHistory: true` but never call `UndoRedo.record`; `el.undo`/`el.redo` are never assigned and no such ids exist in `index.html`.
- **File refs:** `src/renderer.js:4350-4391` (reorder), `:3831-3904` (draw/shape/link/redact), `:143-144` (unbound buttons), `src/index.html` toolbar (no undo/redo ids)
- **Reproduction:** reorder pages, press Ctrl+Z - the previous state is not restored (it may jump to an older snapshot or do nothing). Shape/redact edits behave the same.
- **Root cause:** two edit paths bypass the `applyStructuralOp` history helper.
- **Proposed correction:** route both paths through `applyStructuralOp` (or record before/after explicitly), and add real Undo/Redo buttons wired to `stepHistory` with enabled/disabled state (the existing `updateUndoRedoButtons` already expects them).
- **Regression risk:** Medium - reorder and draw tools have their own reload logic; keep behavior identical apart from history.
- **Required tests:** renderer tests asserting a snapshot is recorded for reorder and each draw-tool op; button state after record/undo/redo.
- **Dependencies:** PR-003 (shared history tests).
- **Estimated effort:** M

### PR-005 - Auto-updater accepts unsigned updates
- **Feature:** Auto-update / release integrity
- **Severity:** P1 (High)
- **Evidence:** `verifyUpdateCodeSignature: false`; release builds are explicitly unsigned.
- **File refs:** `package.json:84`; `.github/workflows/ci-cd.yml:107`; `.github/workflows/production-release.yml:313`
- **Reproduction:** static finding - a tampered `latest.yml` + installer served from the GitHub release would be accepted by `electron-updater`.
- **Root cause:** no code-signing certificate; signature verification disabled to make updates work.
- **Proposed correction (decision required):** either acquire a code-signing certificate and enable verification, or document the accepted risk and mitigate (pinned release checksums verified before install, HTTPS-only feed, branch protection on releases). No workflow change without owner approval.
- **Regression risk:** High if signing is introduced incorrectly (updates stop). Must be staged with a test channel.
- **Required tests:** updater unit tests for signature-required configuration; release dry-run on a private tag.
- **Dependencies:** owner decision, certificate availability.
- **Estimated effort:** L

### PR-006 - Electron 30.5.1 is out of security support
- **Feature:** Runtime/platform
- **Severity:** P1 (High)
- **Evidence:** installed Electron 30.5.1; `npm audit` lists many Electron advisories; Electron supports only the latest three majors.
- **File refs:** `package.json:31`
- **Reproduction:** `node -p "require('./node_modules/electron/package.json').version"`; `npm audit`.
- **Root cause:** no upgrade cadence.
- **Proposed correction:** plan an incremental Electron upgrade (30 → next LTS majors) with compatibility verification for pdf.js, pdf-lib, tesseract.js, electron-updater and the sandboxed preload; keep `sandbox`/`contextIsolation` intact. Do not blind-upgrade.
- **Regression risk:** High - Electron majors change Chromium/Node versions; the renderer, preload and updater need re-verification.
- **Required tests:** full Jest suite, E2E smoke, manual Windows run, installer build.
- **Dependencies:** PR-005 decision (signing interacts with Electron version), release workflow.
- **Estimated effort:** XL (own plan and branch).

### PR-007 - Windows ICO contains only a 16×16 image
- **Feature:** Branding / installer assets
- **Severity:** P1 (High for packaging quality; no data loss)
- **Evidence:** parsed ICO header: 1 entry, 16×16, 710-byte payload, 732 bytes total. The backup ICO has 16/32/48/256 entries. `generate_icon.py` requests all sizes 16-512.
- **File refs:** `assets/brand/puthiflow.ico`; `generate_icon.py:32,123-137`
- **Reproduction:** open the taskbar/Alt-Tab/installer icon - Windows upscales the 16×16 bitmap.
- **Root cause (likely):** Pillow's ICO writer only emits sizes up to the largest source image; the script saves from `images[0]`, the 16×16 PNG, so the requested larger sizes are silently dropped (the script's own verify step would report them missing).
- **Proposed correction:** build the ICO from the 256/512 PNG (base = largest), keep the multi-size list, and make the verify step a hard failure in the generation script.
- **Regression risk:** Low - asset-only change; verify the ICO opens in Explorer and the NSIS installer.
- **Required tests:** header parse asserting entries {16,32,48,256}; installer smoke build.
- **Dependencies:** none.
- **Estimated effort:** S

### PR-009 - Bengali / mixed-script editing is unverified
- **Feature:** Text detection, form values, OCR layer, text overlay
- **Severity:** P1 (High for the product's Bangla commitment)
- **Evidence:** fixtures only cover generic/corrupt/empty/truncated PDFs; Bangla form/OCR tests are unit-level at best.
- **File refs:** `tests/helpers/pdfFixtures.cjs:15-70`; `src/form-fields.js:67-130`; `src/ocr-text-layer.js`; `src/text-detect.js`
- **Reproduction:** not reproducible today - no fixture exists.
- **Root cause:** no Bangla/mixed fixture in the test corpus.
- **Proposed correction:** add small, self-made Bangla and mixed Bangla-English PDF fixtures (text-based and scanned), then regression tests for detection boxes, form value normalization, and OCR text-layer placement.
- **Regression risk:** Low - test-only additions (fixture files are new test assets).
- **Required tests:** the new fixtures through text-detect, form-fields, ocr-text-layer, and a save→reopen workflow.
- **Dependencies:** none.
- **Estimated effort:** M

### PR-020 - Save fallback cannot work for documents over 32 MB
- **Feature:** Save
- **Severity:** P1 (Medium)
- **Evidence:** `state.sourceBytes` is deliberately null above 32 MB; `getWorkingBytes()` falls back to it and otherwise throws.
- **File refs:** `src/renderer.js:59,914-924,1013-1014`
- **Reproduction:** open a >32 MB PDF where pdf.js `saveDocument()` is unavailable/fails, then save → "This document cannot be edited."
- **Root cause:** memory guard on source retention without an alternative persistence path.
- **Proposed correction:** keep the guard, but surface a precise, non-destructive error and never mark dirty false; if pdf.js cannot serialize, offer "Save original copy" instead of failing silently. (No new feature - just a correct failure path.)
- **Regression risk:** Low.
- **Required tests:** renderer test with a mocked pdfDoc lacking `saveDocument` and null sourceBytes; assert dirty stays true and no file write is attempted.
- **Dependencies:** PR-001.
- **Estimated effort:** S

## P2 - UX, consistency, tests, hygiene

### PR-008 - "Edit text" is overlay-only; rotated/zoomed detection untested
- Feature: text detect/replace. Severity: P2. Evidence: overlay freeText on top of original text. File refs: `src/renderer.js:3259-3666`, `src/text-detect.js:42-149`, `docs/architecture/PUTHIFLOW_PDF_ARCHITECTURE.md:63-64,233`. Repro: open a rotated page, use Edit Text, inspect box alignment. Root cause: pdf.js has no content-stream text editing. Correction: verify/repair coordinate mapping for rotation and zoom (`text-detect.js` transform composition) and make the UI wording honest ("add replacement text over selection"). Regression risk: Medium (coordinate math). Required tests: text-detect unit cases for rotation 0/90/180/270 and zoom levels; renderer overlay placement. Dependencies: PR-009 fixtures. Effort: M.

### PR-010 - Dead/unwired editing exports and IPC surface
- Feature: pdf-ops / preload. Severity: P2. Evidence: 7 exports with no caller; `set-metadata` IPC never invoked. File refs: `src/pdf-ops.js:455,500,552,596,801,1021,1058`; `src/preload.js:112-120`; `src/main.js:707`. Repro: static. Root cause: abandoned features. Correction: remove the dead exports/IPC or wire them deliberately after owner decision (removing is not a new feature). Regression risk: Low (grep for callers first). Required tests: none for removal; if kept, add tests. Dependencies: owner decision. Effort: S.

### PR-011 - Dependency advisory backlog
- Feature: dependencies. Severity: P2 (mostly dev chain). Evidence: 96 advisories (12 critical/28 high/52 moderate/4 low). File refs: `package.json`, `package-lock.json`. Repro: `npm audit`. Root cause: pinned old build tooling. Correction: triage into runtime vs dev; only upgrade after compatibility verification (Electron/PDF.js/pdf-lib/tesseract). Do not blind-upgrade. Regression risk: High per package. Required tests: full suite + E2E after any upgrade. Dependencies: PR-006. Effort: L.

### PR-012 - Ctrl+B/I/U do not match their labels
- Feature: keyboard shortcuts / formatting. Severity: P2. Evidence: they focus font/size/colour controls instead of toggling. File refs: `src/renderer.js:4830-4846`. Repro: select text annotation, press Ctrl+B. Root cause: shortcut stubs. Correction: dispatch the real pdf.js editor params (bold/italic/underline) or remove the misleading shortcuts. Regression risk: Low. Required tests: renderer shortcut test. Dependencies: none. Effort: S.

### PR-013 - Metadata editor is undiscoverable
- Feature: metadata. Severity: P2. Evidence: Ctrl+Shift+M only. File refs: `src/renderer.js:4867-4870`. Repro: use the UI without knowing the shortcut - no path to metadata. Root cause: no menu entry. Correction: add an existing menu item entry (no new menu) or surface it in the pages menu. Regression risk: Low. Required tests: renderer menu test. Dependencies: none. Effort: S.

### PR-014 - Editing interaction tests missing
- Feature: test coverage. Severity: P2. Evidence: no tests for freetext formatting, font/size/colour, shape/link/redact, signature, page reorder, metadata, renderer stamp placement, print; OCR picker only. File refs: `tests/*.test.js`, `src/renderer.js` paths listed in the audit. Repro: `npx jest --listTests` and compare with the inventory. Root cause: interaction tests are harder than pure ones. Correction: add renderer tests for each path, using existing mocks. Regression risk: Low. Required tests: these are the tests. Dependencies: none. Effort: L.

### PR-015 - Regression fixture corpus missing
- Feature: tests. Severity: P2. Evidence: fixtures only makePdf/corrupt/empty/truncated. File refs: `tests/helpers/pdfFixtures.cjs`. Repro: grep fixture builders. Root cause: corpus never grew with features. Correction: add small generated fixtures (rotated pages, mixed sizes, form-enabled, annotated, image, scanned, Bangla/mixed) - generated by scripts, committed under a size cap. Regression risk: Low. Required tests: a `pdf-workflow` matrix consuming them. Dependencies: PR-009. Effort: M.

### PR-016 - Documentation drift
- Feature: docs. Severity: P2. Evidence: README 1.0.0/Electron ^30.0.0, SECURITY.md 1.0.x, PRODUCT.md platform "web", architecture scaffold. File refs: `README.md:57,87`; `SECURITY.md:7`; `PRODUCT.md:7`; `docs/architecture.md`. Repro: read the files. Root cause: no doc update step. Correction: update the values from `package.json`/tags and fill `docs/architecture.md` from the existing architecture doc. Regression risk: None. Required tests: none (docs review). Dependencies: none. Effort: S.

### PR-017 - Repository hygiene
- Feature: repo. Severity: P2. Evidence: tracked backup ICO dir, 7 MB pdf.js maps, 615 MB pack, stale branches/stash. File refs: `assets/brand/_backup_20261209-164645/`, `src/vendor/pdfjs/build/*.map`. Repro: `git ls-files`, `git count-objects -vH`. Root cause: accumulated artifacts. Correction: remove the tracked backup dir and maps in an approved cleanup commit; prune branches only with owner approval (the stash must be preserved). Regression risk: Low. Required tests: build + suite after removal. Dependencies: owner approval. Effort: S.

### PR-018 - CI does not validate this branch
- Feature: CI. Severity: P2. Evidence: triggers are main/clean-main only. File refs: `.github/workflows/ci-cd.yml:3-9`. Repro: push this branch - no CI run. Root cause: deliberate trigger scoping. Correction: open a PR to main (owner action) or add a safe `workflow_dispatch` run - no workflow change without approval. Regression risk: Low. Required tests: the CI run itself. Dependencies: owner. Effort: S.

### PR-019 - Large-document performance unverified
- Feature: performance. Severity: P2. Evidence: no profiling evidence; thumbnail and OCR canvases are the hot spots. File refs: `src/renderer.js:4167-4256,1489`. Repro: open a 300+ page PDF and profile. Root cause: no measurement. Correction: measure first (startup, open, thumbnails, OCR, undo) and fix only measured hot spots. Regression risk: Medium. Required tests: a scripted benchmark and the E2E smoke. Dependencies: runtime environment. Effort: M-L.

### PR-022 - `shell.openExternal` without URL allowlist
- Feature: security. Severity: P2. Evidence: any http(s) URL from window.open/navigation attempts is opened externally; in a renderer-compromise scenario this can exfiltrate data via `window.open`. File refs: `src/main.js:443-445,451-455`. Repro: static. Root cause: scheme-only validation. Correction: parse with `new URL`, allow only `https:`, reject credentials/IDN surprises, require a user gesture and confirm with the user before opening. Regression risk: Low. Required tests: main-process unit tests for `http:`, `https:`, `file:`, `javascript:`, userinfo and IDN inputs. Dependencies: none. Effort: S.

### PR-024 - Release workflow exposes a write token to every job
- Feature: release supply chain. Severity: P1 (security). Evidence: workflow-level `permissions: contents: write`; `actions/checkout` persists credentials in the workspace by default; actions pinned to mutable tags. File refs: `.github/workflows/production-release.yml:23-24,242,290,384-398`. Repro: static - a malicious lifecycle script in a build job inherits push/publish capability. Root cause: permission scope is workflow-wide instead of job-scoped. Correction: default `contents: read`, grant `contents: write` only to the publish job, set `persist-credentials: false`, pin actions to commit SHAs, consider `npm ci --ignore-scripts` and artifact attestation. Regression risk: Medium (release job needs the write scope where it publishes). Required tests: a canary step asserting push fails in build jobs; release dry-run. Dependencies: owner approval for workflow changes. Effort: S-M.

### PR-025 - Aggregate IPC payload size is unbounded
- Feature: IPC payload validation / memory. Severity: P1 (Medium). Evidence: per-item caps only (64 MB/image, 32 MB/OCR page) while arrays can hold 500 entries; `save-pdf` has no size cap; structured clone happens before processing. File refs: `src/main.js:22-23,498-510,542-543,604-635,783-814`. Repro: invoke OCR/export with a payload just above a plausible aggregate budget and observe main-process memory pressure. Root cause: no total byte budget per IPC call. Correction: enforce an aggregate cap before cloning/processing, reject early with a clear error, and write exports incrementally where practical. Regression risk: Low-Medium (must not reject legitimate large exports silently). Required tests: main-process tests at the budget boundary for each channel. Dependencies: none. Effort: M.

### PR-027 - Shape tool renders ellipse and polygon as rectangles
- **Feature:** shape annotation (`#tool-shape`)
- **Severity:** P2 (Medium)
- **Evidence:** the `ellipse` and `polygon` switch branches call `page.drawRectangle` with identical parameters (verified); `arrow` draws a plain line with no head.
- **File refs:** `src/pdf-ops.js:895-985` (ellipse ~922-933, polygon ~956-967)
- **Reproduction:** Editor mode → Shape → choose ellipse or polygon → draw → a rectangle is produced.
- **Root cause:** copy-pasted case branches; pdf-lib offers `drawEllipse` and path/SVG primitives.
- **Proposed correction:** use `page.drawEllipse` for ellipse and path/line segments for polygon; only add an arrowhead if the existing UI already promises one.
- **Regression risk:** Low.
- **Required tests:** assertions in `scripts/pdf-ops-verify.mjs` for the produced drawing operators.
- **Dependencies:** none.
- **Estimated effort:** S

### PR-028 - Structural edit can be applied to a replaced document
- **Feature:** page ops / history
- **Severity:** P1 (Medium)
- **Evidence:** `applyStructuralOp` awaits `getWorkingBytes()` and the producer without capturing/checking the document token; it then loads the result and records history (verified).
- **File refs:** `src/renderer.js:1859-1927`
- **Reproduction:** start a slow structural op (e.g. merge on a large PDF), then open another PDF before it finishes - the old document's bytes can overwrite the new one and pollute its history.
- **Root cause:** no loadToken/session guard around the async edit pipeline.
- **Proposed correction:** capture `state.loadToken` and `state.pdfDoc` before the awaits; abort silently if either changed; never record a snapshot for a superseded document.
- **Regression risk:** Medium - must not break the normal single-document flow.
- **Required tests:** renderer test that simulates a document replacement while the producer is pending and asserts no reload/history record.
- **Dependencies:** PR-003/PR-004 for shared history tests.
- **Estimated effort:** M

### PR-029 - Blob save fallback revokes the object URL too early
- **Feature:** save / export fallback (non-Electron path)
- **Severity:** P2 (Low)
- **Evidence:** `a.click(); URL.revokeObjectURL(a.href);` in the same tick (also for JSON export).
- **File refs:** `src/renderer.js:1243-1248`, `:1442-1445`
- **Reproduction:** in the browser fallback with a large blob, the download can be cancelled before it starts (needs runtime confirmation).
- **Root cause:** revocation not deferred.
- **Proposed correction:** revoke on a later tick (or when the download has started).
- **Regression risk:** Low.
- **Required tests:** renderer test with fake timers asserting revoke happens after click.
- **Dependencies:** none.
- **Estimated effort:** S

### PR-030 - Draw tools ignore page rotation
- **Feature:** shape / link / redact
- **Severity:** P2 (Low-Medium)
- **Evidence:** the draw view is built with `rotation: 0` while `editor-geometry.js` supports 90/180/270 (verified).
- **File refs:** `src/renderer.js:3742-3747`; `src/editor-geometry.js:69-83`
- **Reproduction:** rotate a page 90°, draw a shape - the rectangle lands rotated/wrong.
- **Root cause:** view built from `clientWidth/clientHeight` with rotation hardcoded.
- **Proposed correction:** read the current page viewport rotation (or page `rotate`) and pass it, with the correct page dimensions.
- **Regression risk:** Low.
- **Required tests:** renderer test with a rotated page; existing geometry tests cover the math.
- **Dependencies:** none.
- **Estimated effort:** S-M

### PR-026 - Launch-argument paths auto-authorized from any local process
- Feature: file authorization. Severity: P2 (Low). Evidence: `parseLaunchArgs` allows every existing PDF/image path from argv, and `second-instance` re-parses another process's command line; the authorizer is never cleared. File refs: `src/main.js:204-230,835-843`; no `authorizedReads.clear()`. Repro: start a second instance with an arbitrary path; the renderer may read it. Root cause: command-line args treated as OS-trusted regardless of origin. Correction: keep authorization for first launch/Explorer handover, require confirmation for second-instance files, and clear the authorizer when a document closes. Regression risk: Low. Required tests: main-process test that second-instance paths are not readable without confirmation. Dependencies: none. Effort: S.

---

## Recommended implementation order (after approval)

1. PR-001, PR-002 (data integrity) + their tests.
2. PR-003, PR-004 (undo/redo) + PR-020.
3. PR-007 (icon) and PR-016 (docs) - small, independent.
4. PR-009, PR-015, PR-014 (regression safety).
5. PR-008, PR-012, PR-013, PR-022, PR-026 to PR-030, PR-010.
6. PR-005 decision, then PR-006 upgrade plan, then PR-011 triage; PR-024 with the next
   release-workflow change and PR-025 with the next IPC hardening pass.
7. PR-017, PR-018, PR-019 with owner involvement.

## Backup and isolation strategy (for the approved implementation phase)

- Verify the tree is clean, then create a timestamped zip/`git archive` backup of the worktree plus a `git bundle` of the current branch and stash (stash preserved untouched).
- Implementation happens in an isolated worktree created from the current HEAD (`ui/ux/design-system-audit-2026`), never on `main`.
- One commit per finding group; no pushes, merges or releases without explicit approval.

## Estimated testing scope

Full Jest suite after every group; targeted tests added per finding; real pdf-ops runner for every serialization change; E2E smoke on Windows for save/reopen, stamp, reorder, undo/redo; installer build smoke for the icon and packaging changes.
