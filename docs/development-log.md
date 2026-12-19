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
- Summary: "Document properties…" was added to the existing Pages menu (enabled with the other structural editor actions), so metadata no longer requires knowing Ctrl+Shift+M.
- Changed areas: `src/index.html` (menu item), `src/renderer.js` (element binding, enable list, click handler), `tests/renderer.test.js`.
- Decisions: reused the existing menu and modal; no new menu or tool.
- Validation: `npx jest` 21 suites / 333 tests PASS; `npm run lint` PASS (0 errors, 15 warnings).
- Follow-up: PR-020 save fallback error path.
