# PuthiFlow Production Readiness Audit

- **Date:** 2026-12-19
- **Repository:** `F:\Development\Projects\PuthiFlow` (origin: `github.com/habibbrox2/puthiflow`)
- **Branch audited:** `ui/ux/design-system-audit-2026` @ `0a8f4ac5` (1 commit ahead of origin, clean working tree)
- **Method:** read-only inspection of source, tests, CI, docs and Git state; `npm run lint`; `npx jest --runInBand`; `npm audit --json`.
- **No source file was modified by this audit.**

## Audit limitations (honest record)

- Subagent delegation was constrained by the free-tier usage limit, but all three
  specialist reports ultimately arrived: security (PF-01..PF-06, merged into §5),
  test coverage, and editing-engine correctness (R1..R15, merged into §6/§9 with
  independent re-verification). Some subagent children were cancelled by the quota;
  their areas are marked unverified rather than assumed clean.
- The Windows E2E harness (`scripts/e2e-smoke.mjs`) was **NOT run** in this pass.
- No Windows installer was built in this pass (Gate A/F remain NOT RUN).
- `npm audit` reflects the registry at audit time; many advisories are in the dev/build chain.

---

## 1. Executive summary

PuthiFlow is a functional Electron PDF reader/editor with unusually solid security
hardening (sandboxed renderer, per-channel IPC sender validation, path allowlisting,
strict CSP) and a green test suite (302/302). It is **not production-ready yet**. The
blocking themes are:

1. **Data-integrity paths around saving and unsaved edits** - saves are written
   non-atomically straight over the target file, and unsaved edits are silently lost when
   the window closes or another document is opened.
2. **Undo/redo** - full-document byte snapshots with a fixed count limit and no memory
   budget, inconsistent coverage (page reorder and draw-tool edits bypass history), and
   no visible Undo/Redo controls.
3. **Supply chain** - unsigned installers, updater signature verification disabled, and an
   out-of-support Electron 30 runtime.
4. **Verification gaps** - no regression fixtures for Bangla/mixed, scanned, rotated,
   form-enabled, annotated or image PDFs; several editing paths have no tests at all.
5. **Packaging/branding regression** - the committed Windows `.ico` is a single 16×16 entry.

Status: **NOT READY** (see §11 and `docs/audits/editing-improvement-plan.md`).

## 2. Repository baseline

| Item | Value |
|---|---|
| App version | 1.3.0 (`package.json:4`), tag `v1.3.0`, CHANGELOG section present - consistent |
| Current branch / HEAD | `ui/ux/design-system-audit-2026` / `0a8f4ac5` |
| Upstream state | 1 commit ahead of `origin/ui/ux/design-system-audit-2026`, not pushed |
| Working tree | Clean; no untracked files |
| Local branches / stash | 12 local branches; `stash@{0}` WIP from `feat/editor-roadmap-e0-p0` (must be preserved) |
| Tracked files | 176 |
| Git pack size | 615.28 MiB (history bloat); worktree ~39.6 MB excluding `.git`, `node_modules`, `dist` |
| Runtime | Node v24.22.1, npm 11.19.1, Windows x64 |
| Installed libs | Electron 30.5.1, pdfjs-dist 4.10.38 (vendored copy also 4.10.38), pdf-lib 1.17.1, tesseract.js 7.0.0, electron-updater 6.8.11, React 18.2.0 |
| CI | `.github/workflows/ci-cd.yml` (push/PR to `main`/`clean-main`, plus manual dispatch) |
| Release | `.github/workflows/production-release.yml` (manual dispatch from `main` only) |

## 3. Architecture assessment

- **Shape:** Electron main process (`src/main.js`, 31 KB) + sandboxed renderer
  (`src/renderer.js`, 174 KB; `src/index.html`, 107 KB incl. CSS and an SVG sprite) +
  preload bridge (`src/preload.js`) + pure PDF-operation module (`src/pdf-ops.js`, 39 KB,
  ESM on vendored pdf-lib) + small pure helpers (`editor-geometry.js`, `stamp-overlay.js`,
  `text-detect.js`, `form-fields.js`, `mode-controller.js`, `ocr-text-layer.js`).
- **Rendering:** pdf.js 4.10.38 is vendored in `src/vendor/pdfjs` (npm `pdfjs-dist` is only
  imported by `src/components/PdfViewer.js`, which is not wired into `index.html`).
- **Editing model:** pdf.js annotation editors for highlight/ink/freeText/stamp, plus
  pdf-lib byte transformations for structural edits, image stamps, metadata, forms and OCR
  layers. Each structural edit reloads the document from new bytes.
- **View/Editor split:** `mode-controller.js` is a pure state machine; the renderer applies
  it (`renderer.js:275-333`). Editor tools are hidden in View mode and the dirty-state
  guard runs on leaving Editor mode (`mode-controller.js:41-52`).
- **Strengths:** clean separation of pure modules for testing; documented fail-closed IPC
  contract (`src/ipc-security.js`); release workflow with immutable tag and asset checks.
- **Debt:** very large renderer and HTML monoliths; dead exports in `pdf-ops.js`; two
  unused React components; project memory (`docs/architecture.md`) is an unfilled scaffold
  while a real architecture document lives at `docs/architecture/PUTHIFLOW_PDF_ARCHITECTURE.md`.

## 4. Existing feature inventory

Discovered from source (renderer function line numbers):

| Feature | Entry point | Core location | Tests |
|---|---|---|---|
| View/Editor mode | `#btn-mode-toggle`, Ctrl+E | `renderer.js:275-333` | mode-controller.test.js, renderer.test.js |
| Text-box annotation (freeText) | `#tool-text` | `renderer.js:841` | renderer.test.js:509 |
| "Edit text" (detect → overlay) | `#tool-edittext`, `#text-zone` | `renderer.js:3259-3666`, `text-detect.js` | text-detect.test.js, renderer.test.js:1331 |
| Highlight / underline / strikeout | `#tool-highlight`, `#tool-underline`, `#tool-strikeout` | `renderer.js:860-878` (pdf.js editors) | renderer.test.js:509 |
| Freehand draw (ink) | `#tool-draw` | `renderer.js:856` | renderer.test.js:509 |
| FreeText formatting | `#group-freetext-format` | `renderer.js:3102-3257` | none |
| Shape / link / redact | `#tool-shape`, `#tool-link`, `#tool-redact` | `renderer.js:3667-3904`, `pdf-ops.js:855,895,986` | none |
| Signature (visual stamp) | `#tool-sign`, `#sig-modal` | `renderer.js:1711-1818` | none |
| Image stamp (move/resize/rotate) | `#tool-image`, `#stamp-editor` | `renderer.js:2466-3086`, `stamp-overlay.js`, `pdf-ops.js:206` | stamp-overlay.test.js, pdf-ops via script; no renderer placement test |
| Combine / insert / replace / delete / rotate | menus, sidebar | `renderer.js:1928-2067`, `pdf-ops.js:116-184` | renderer.test.js, pdf-ops.test.js |
| Reorder pages (thumbnails) | `#btn-thumbnails` | `renderer.js:4142-4397`, `pdf-ops.js:350` | none |
| Crop / background | `#btn-crop`, `#btn-set-background` | `renderer.js:541-622`, `pdf-ops.js:673,709` | renderer.test.js, pdf-ops.test.js |
| Images → PDF | `#menu-images-to-pdf`, drag-drop | `renderer.js:2286-2503`, `pdf-ops.js:296` | renderer.test.js, pdf-ops.test.js |
| Export PNG (current/all) | menus | `renderer.js:2093-2192` | renderer.test.js, main-process.test.js |
| Save PDF | `#btn-save`, Ctrl+S | `renderer.js:914-924,1217-1260`, `main.js:498` | renderer.test.js, preload.test.js, main-process.test.js |
| Undo / redo | Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z only | `renderer.js:100-145,1859-1927` | renderer.test.js:807 |
| Form fill / scan / export / flatten | forms panel, widgets | `renderer.js:1266-1499`, `form-fields.js`, `pdf-ops.js:405,423` | renderer.test.js, pdf-ops.test.js |
| OCR + invisible text layer | `#form-ocr`, `#ocr-lang` | `renderer.js:1500-1683`, `main.js:536-655`, `ocr-text-layer.js` | renderer.test.js:534 (picker), `scripts/ocr-text-layer-check.mjs` |
| Metadata edit | Ctrl+Shift+M only | `renderer.js:414-493`, `pdf-ops.js:639` | none |

Honest qualification: "Edit text" is **not** editing the original PDF text. It detects text
boxes with pdf.js and places a freeText overlay on top; the original text remains
(`docs/architecture/PUTHIFLOW_PDF_ARCHITECTURE.md:63-64,233`).

Dead/unwired code found: `addWatermarkText`, `addWatermarkImage`, `addHeaderFooter`,
`addPageNumbers`, `replaceTextContent`, `searchAndRedact` (stub), `addFormField`
(`pdf-ops.js:455,500,552,596,801,1021,1058`) have no UI caller and no tests; the
`puthiflow:set-metadata` IPC (`preload.js:112-120`, `main.js:707`) is never called.

## 5. Security findings

Verified hardened (with evidence):

- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity: true`
  (`main.js:427-435`).
- Every IPC channel is wrapped by sender validation (`main.js:50-62`,
  `ipc-security.js:47-53`); the updater receives the guarded registrar
  (`main.js:88-96`), so no unguarded `ipcMain.handle` is reachable from the renderer;
  navigation is locked to the entry document (`main.js:451-457`,
  `ipc-security.js:60-64`).
- File reads/writes require paths handed over by the user or OS
  (`ipc-security.js:73-91`, `main.js:468-495`).
- Strict CSP: `default-src 'self'`, `object-src 'none'`, no remote scripts (`index.html:7`).
- OCR worker always terminated in `finally` (`main.js:599-601`); language allowlist and
  size limits (`main.js:542-546`).

Findings:

| ID | Severity | Finding | Evidence |
|---|---|---|---|
| PR-005 | High | Updater accepts unsigned updates: `verifyUpdateCodeSignature: false`; installers are built unsigned | `package.json:84`; `ci-cd.yml:107`; `production-release.yml:313` |
| PR-006 | High | Electron 30.5.1 is outside Electron's supported window (latest three majors), so no security fixes; `npm audit` flags Electron with many CVEs | `package.json:31`; Node v24 environment |
| PR-011 | Medium | 96 npm advisories: 12 critical, 28 high, 52 moderate, 4 low - mostly dev/build chain (electron-forge/packager/builder, jest, babel), but several touch runtime packaging | `npm audit --json` output |
| PR-010 | Low | Unused privileged surface: `puthiflow:set-metadata` exposed though never called | `preload.js:112-120`, `main.js:707` |
| PR-022 | Low-Medium | `shell.openExternal` receives any `http(s)` URL from window-open/navigation attempts, without an allowlist; in a renderer-compromise scenario `window.open` could be used for data exfiltration | `main.js:443-445,451-455` |
| PR-024 | Medium | Release workflow grants `contents: write` to every job and checks out with persisted credentials; actions are pinned to mutable tags, so a compromised build step or dependency script can push or publish | `production-release.yml:23-24,242,290,384-398` |
| PR-025 | Medium | Aggregate IPC payloads are unbounded (per-item caps only): OCR worst case 500×32 MB, image export 500×64 MB, `save-pdf` has no size cap - memory-exhaustion DoS of the main process | `main.js:22-23,498-510,542-543,604-635,783-814` |
| PR-026 | Low | Launch-argument paths are auto-authorized, including `second-instance` command lines from any local process, and the authorizer is never cleared | `main.js:204-230,835-843`; no `authorizedReads.clear()` call |

## 6. Editing engine findings

| ID | Severity | Finding | Evidence |
|---|---|---|---|
| PR-001 | High (P0) | Saves are non-atomic: `fs.writeFileSync` writes directly over the target, and the default target is the currently opened file. A crash, disk-full or locked file mid-write can destroy the last valid document | `main.js:498-511,513-533,767-815` |
| PR-002 | High (P0) | Unsaved edits are lost silently: dirty state is only consulted when leaving Editor mode. Opening another PDF or closing the window discards edits with no prompt | `renderer.js:5065` (only consumer), `main.js:461-464,862-868`, no `beforeunload` in renderer |
| PR-003 | High (P1) | Undo history stores full PDF byte copies, limit 20 + original, no byte budget: up to ~21× document size in memory (a 100 MB PDF ≈ 2 GB) | `renderer.js:100-137` |
| PR-004 | High (P1) | Undo coverage is inconsistent: page reorder (`renderer.js:4350-4391`) and shape/link/redact (`renderer.js:3831+`) reload bytes without recording a snapshot; Undo/Redo buttons do not exist (`el.undo`/`el.redo` referenced at `renderer.js:143-144` but never assigned; no ids in `index.html`) | same |
| PR-020 | Medium | For documents >32 MB, `state.sourceBytes` is null by design, so the save fallback cannot work if pdf.js `saveDocument()` is unavailable - the edit is only in memory and saving throws | `renderer.js:59,914-924,1013-1014` |
| PR-009 | Medium | Bengali/mixed-script editing is unverified: no Bangla or mixed fixture; form/OCR Unicode has unit coverage only | `tests/helpers/pdfFixtures.cjs`, `form-fields.js:67-130` |
| PR-008 | Medium | "Edit text" is overlay-only; UI must not imply original text replacement. No test for rotated/zoomed page detection | `renderer.js:3259-3666`; architecture doc cited above |
| PR-027 | Medium | Shape tool draws **ellipse** and **polygon** as rectangles (and "arrow" as a plain line) | `pdf-ops.js:895-985` (`ellipse`/`polygon` cases call `page.drawRectangle`) |
| PR-028 | Medium | Race: `applyStructuralOp` captures `before` bytes with no loadToken check; a document opened while the producer runs can receive the old document's edit and history entry | `renderer.js:1859-1927` |
| PR-029 | Low | Blob save fallback revokes the object URL immediately after `a.click()`, which can cancel the download in some Chromium versions (verify at runtime) | `renderer.js:1243-1248` |
| PR-030 | Low-Medium | Draw tools map viewport points with `rotation: 0` hardcoded, so shape/link/redact rectangles are wrong on rotated pages | `renderer.js:3742-3747`, `editor-geometry.js:69-83` |

Rejected or unconfirmed specialist findings (recorded for transparency):

- `dataset.pageNumber` (claimed mismatch with `data-page-number`): **rejected** -
  `dataset.pageNumber` is exactly the accessor for `data-page-number`, which pdf.js sets
  at `src/vendor/pdfjs/web/pdf_viewer.mjs:5473`.
- Background painted behind page content: **by design**, per the comments at
  `pdf-ops.js:735-740`; visibility on opaque pages is a UX expectation question, not a defect.
- pdf.js loading-task leak on superseded loads: **not confirmed** - the stale path calls
  `pdfDoc.destroy()`, which in pdf.js tears down the loading task.
- Stamp drag without pointer capture: a design choice (window-level listeners are used).
- `assertPageIndex` message wording: cosmetic only.
- `searchAndRedact` is a verified no-op and `replaceTextContent` has suspect coordinate
  math, but both are dead code with no UI caller - folded into PR-010.

Healthy: document replacement is guarded by `loadToken` and only destroys the old document
after the new one parses (`renderer.js:977-1051`); OCR worker lifecycle is correct.

## 7. Performance findings

| ID | Severity | Finding | Evidence |
|---|---|---|---|
| PR-019 | Medium | Unverified large-document behavior: renderer renders thumbnail canvases and OCR pages at scale 2; no profiling evidence in the repo for >300-page documents | `renderer.js:4167-4256,1489`; PRODUCT.md memory constraint |
| PR-003 | High | Undo snapshots are the largest known memory multiplier (see §6) | `renderer.js:100-137` |
| PR-023 | Low | Repo/build bloat: 7 MB of pdf.js source maps tracked; 615 MB Git pack; 5 MB ignored `eng.traineddata` at repo root | `src/vendor/pdfjs/build/*.map`, `git count-objects -vH` |

No evidence of canvas or object-URL leaks was found in the inspected paths; object URLs
created for downloads and stamp previews are revoked (`renderer.js:1245-1248,1442-1445,
2233-2255,2697-2731`).

## 8. UX findings

| ID | Severity | Finding | Evidence |
|---|---|---|---|
| PR-012 | Medium | Ctrl+B/I/U do not toggle bold/italic/underline; they move focus to font, size and colour controls | `renderer.js:4830-4846` |
| PR-013 | Medium | Metadata editor has no visible entry point (Ctrl+Shift+M only) | `renderer.js:4867-4870` |
| PR-004 | High | Undo/redo is keyboard-only and invisible; no disabled/enabled affordance | see §6 |
| PR-007 | Medium | The Windows icon is a single 16×16 image, so it is blurry in the taskbar (32), Alt-Tab (256), Explorer and the installer. The previous ICO had 16/32/48/256 entries | `assets/brand/puthiflow.ico` (732 bytes, 1 entry 16×16); `generate_icon.py:32,123-137` |

Healthy UX direction: View/Editor distinction is explicit with labels, `aria-pressed`,
status text and a dirty-state confirm (`renderer.js:275-333`, `mode-controller.js:41-52`).

## 9. Test coverage findings

- **Executed:** `npx jest --runInBand` → **PASS**, 15/15 suites, 302/302 tests.
- **Static:** `npm run lint` → **PASS** (exit 0), 0 errors, 18 warnings.
- **Real serialization:** pdf-ops tests run through a real Node runner
  (`scripts/pdf-ops-verify.mjs`, real pdf-lib), and `tests/pdf-workflow.test.js` loads real
  2/12/60-page documents and rejects corrupt ones through real pdf.js in a Node child
  process - good practice. Renderer tests mock pdf-ops (`tests/renderer.test.js:44`).
- **Gaps (PR-014):** no tests for freeText formatting, font/size/colour, shape/link/redact,
  signature, page reorder, metadata, print, or renderer-level image-stamp placement; OCR
  has no Jest suite (only the standalone layer check script); undo/redo coverage is a
  single rotate-page case (no multi-edit sequence, redo-tail, memory cap or failed-edit test).
- **Fixture gaps (PR-015):** `tests/helpers/pdfFixtures.cjs` only builds generic/corrupt/
  empty/truncated PDFs. `scripts/make-editor-corpus.mjs` generates rotated/A3/images-only
  corpus PDFs, but Bangla and Bijoy entries are deferred (no fontkit), and there is no
  form-enabled, annotated, mixed Bangla-English or image+text+undo fixture.
- **E2E:** `scripts/e2e-smoke.mjs` exists and covers open/render/navigation/zoom/sidebar/
  rotate; **NOT RUN** in this audit. `test-artifacts/` contains older screenshots and logs,
  which are not evidence for the current HEAD.

## 10. Release readiness findings

| ID | Severity | Finding | Evidence |
|---|---|---|---|
| PR-018 | Medium | CI only runs for pushes/PRs to `main`/`clean-main`; the current branch (1 unpushed commit with 2 519 insertions across renderer/index/pdf-ops) is unvalidated by CI | `ci-cd.yml:6-9`; `git diff --stat origin/…..HEAD` |
| PR-016 | Medium | Documentation drift: README still advertises `PuthiFlow-Setup-1.0.0.exe` and Electron ^30.0.0; SECURITY.md supports only 1.0.x; PRODUCT.md says platform "web"; `docs/architecture.md` is an unfilled scaffold | `README.md:57,87`; `SECURITY.md:7`; `PRODUCT.md:7`; `docs/architecture.md` |
| PR-017 | Low | Repo hygiene: tracked backup directory `assets/brand/_backup_20261209-164645/`; stale branches and a stash; large pack | `git ls-files`, `git count-objects -vH` |

Strengths: version is consistent across package.json, tag and CHANGELOG; the release
workflow enforces manual main-only dispatch, immutable tags, artifact verification and
cleanup (`.github/workflows/production-release.yml`); the installer script and shell
integration are deliberately scoped to HKCU (`build/installer.nsh`,
`src/shell-integration.js`).

## 11. Prioritized remaining work

1. **P0 - data integrity:** atomic save (temp + rename, original preserved) and
   unsaved-changes guards (window close, document replacement) - PR-001, PR-002.
2. **P1 - editing correctness/memory:** undo byte budget, complete undo coverage and
   visible controls - PR-003, PR-004; large-document save path - PR-020.
3. **P1 - supply chain:** updater integrity decision and Electron support upgrade plan -
   PR-005, PR-006.
4. **P1 - Unicode/Bangla verification:** PR-009.
5. **P2 - regression safety, UX, hygiene, docs:** PR-007, PR-008, PR-010 to PR-019,
   PR-022, PR-024 to PR-030 (PR-027 shape rendering and PR-028 edit race are the most
   concrete among these).

Full details, root causes, corrections, regression risk, required tests and effort
estimates: `docs/audits/editing-improvement-plan.md`.
Test matrix: `docs/audits/editing-regression-matrix.md`.

## 12. Evidence and exact file references

Commands run and results:

- `git status --short --branch; git remote -v; git log --oneline -10; git branch -a; git stash list`
  → branch ahead 1, clean tree, stash present.
- `npm run lint` → exit 0, 18 warnings (unused vars/console in `src/components/*`, `main.js:82`,
  `pdf-ops.js:812-1031`, `renderer.js:14-5091`).
- `npx jest --runInBand` → 15 suites / 302 tests passed, 26.3 s.
- `npm audit --json` → 96 advisories (12 critical / 28 high / 52 moderate / 4 low).
- ICO header parse → `assets/brand/puthiflow.ico`: 1 entry, 16×16, 710-byte payload,
  732 bytes total; backup ICO: 4 entries (16/32/48/256).

Primary source references are inline in each section. Key files: `src/main.js`,
`src/preload.js`, `src/ipc-security.js`, `src/renderer.js`, `src/pdf-ops.js`,
`src/editor-geometry.js`, `src/stamp-overlay.js`, `src/text-detect.js`,
`src/form-fields.js`, `src/mode-controller.js`, `src/ocr-text-layer.js`,
`src/updater.js`, `src/shell-integration.js`, `tests/`, `.github/workflows/`,
`package.json`, `docs/architecture/PUTHIFLOW_PDF_ARCHITECTURE.md`.
