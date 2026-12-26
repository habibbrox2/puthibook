# PuthiBook × PdfCraft — Phase 2 Specification: Feature Parity & Module Mapping

**Status:** Proposed — planning only. No implementation, packaging, migration, or release action is approved by this document.
**Date:** 2026-12-24
**PuthiBook baseline:** `habibbrox2/puthibook` `main` @ `4bab75b` (`1.4.20`)
**PdfCraft baseline:** `storytold/pdfcraft` `f38a5d82557b94dabdfa3ad7aad930fffa246597` (`0.23.1`)
**Android baseline:** `android/` workspace `0.18.1`; Gradle app version `1.4.20`

---

## 1. Scope

This specification defines:

1. The feature parity matrix between the current PuthiBook Windows application and PdfCraft `0.23.1`.
2. The mapping from current PuthiBook source modules to PdfCraft crates and application modules.
3. Preservation requirements for Bengali OCR, Bijoy/Bangla font workflows, Windows identity, release policy, and Android.
4. Open decisions that must be approved before Phase 3 foundation migration begins.

### Explicitly out of scope for this phase

- Writing or modifying application code.
- Replacing the Android application or deleting its Rust engine snapshot.
- Copying PdfCraft's upstream release workflow or signing identity.
- Changing `com.puthibook.app`, Windows shell verbs, release artifact names, or updater production configuration.
- Claiming feature parity where PdfCraft has a documented limitation.

---

## 2. Verified baseline evidence

| Area | Evidence |
|---|---|
| PuthiBook Windows runtime | Electron `30.5.1`; vanilla JS renderer; `pdfjs-dist` and `pdf-lib` vendored |
| PuthiBook OCR | `src/main.js:700-795`; bundled `assets/ocr/ben.traineddata.gz` and `eng.traineddata.gz` |
| PuthiBook Bijoy/Bangla | `src/renderer.js:2148-2210`; font picker groups in `src/index.html:2916-2938` |
| PuthiBook redaction | `src/pdf-ops.js:1019-1038` draws overlay rectangles only; no content-stream removal |
| PuthiBook signatures | Visual-only note in `src/index.html:2912` |
| PdfCraft workspace | `Cargo.toml`: `crates/*`, `apps/*`, `xtask`; version `0.23.1`, `MIT OR Apache-2.0` |
| PdfCraft apps | `apps/pdfcraft` (desktop), `pdfcraft-cli`, `pdfcraft-web`, `pdfcraft-ocr-worker` |
| PdfCraft engine façade | `crates/engine` owns open documents, edit history, tool catalogue; no UI toolkit below it |
| PdfCraft desktop shell | `crates/ui-egui`; `apps/pdfcraft/src/{startup,single_instance,reopen,windows_manifest}.rs` |
| PdfCraft OCR | `crates/ocr`: `ocrs` (unaccented Latin only) and optional external `tesseract` CLI with allow-listed languages |
| PdfCraft packaging | `packaging/windows/`: MSI, portable ZIP, install policy, signing and security scripts |

> Note: upstream PdfCraft documentation describes the project as alpha. Its own README lists existing-text editing, non-Latin OCR, office format fidelity, and signature token/long-term validation as thin or incomplete. Those limits are treated as migration facts, not marketing claims.

---

## 3. Target workspace architecture

### 3.1 Proposed repository layout

PuthiBook should be re-founded on the PdfCraft workspace while keeping PuthiBook's product boundary separate from upstream engine code:

```text
PuthiBook/
├── apps/
│   └── puthibook/                 # PuthiBook desktop product shell (replaces Electron app)
├── crates/
│   ├── pdfcraft-*/                # Upstream PdfCraft engine crates (retain names for upstream tracking)
│   ├── ui-egui/                   # PdfCraft egui shell; PuthiBook theme/brand integration
│   └── puthibook-bangla/          # PuthiBook extension: Bengali OCR recognizer + Bangla/Bijoy helpers (proposed)
├── packaging/
│   └── windows/                   # PuthiBook MSI/portable packaging, shell integration, signing policy
├── android/                       # Existing Android subproject; preserved and reconciled separately
├── assets/
│   └── brand/puthibook/           # PuthiBook-only brand assets
├── .github/workflows/             # PuthiBook-owned CI and manual production-release policy
├── NOTICE, ATTRIBUTION.md, LICENSE-*  # Upstream and third-party attribution
└── Cargo.toml                     # Workspace
```

**Decision rationale:** keeping upstream crate names and `pdfcraft-*` packages reduces merge conflicts when pulling future PdfCraft updates. Product identity lives in `apps/puthibook`, PuthiBook-specific extensions, packaging, assets, and workflows—not in renamed engine crates.

### 3.2 Architectural boundaries

| Layer | Owns | Must not own |
|---|---|---|
| `crates/pdfcraft-engine` and lower crates | Parsing, rendering, editing, annotations, forms, OCR, redaction, signing, history | Window, installer, PuthiBook branding |
| `crates/ui-egui` | Desktop UI, canvas, panels, dialogs, modes | Electron/DOM IPC, installer/update policy |
| `apps/puthibook` | PuthiBook startup, single-instance behavior, file association entry, update feed, user-data migration, PuthiBook-specific commands | PDF parsing/editing logic |
| `crates/puthibook-bangla` (proposed) | PuthiBook Bengali OCR recognizer/add-on and Bangla/Bijoy compatibility helpers | Product theme, release policy |
| `packaging/windows` | MSI/portable layout, ProgID, shell verbs, uninstall cleanup, signing hooks | Engine or UI behavior |

---

## 4. Feature parity matrix

Status legend:

- **Native** — PdfCraft provides the capability in an appropriate crate; migration primarily needs UI/identity integration.
- **Native + config** — capability exists but needs PuthiBook configuration or workflow adaptation.
- **Partial / verify** — capability exists in some form; parity must be proven by regression tests before claiming it.
- **Gap** — must be implemented or explicitly accepted as a product change.
- **Security blocker / must fix** — current PuthiBook behavior is not safe to carry forward as-is.

| # | Capability | Current PuthiBook behavior | PdfCraft 0.23.1 source | Status | Migration requirement |
|---|---|---|---|---|---|
| 1 | Open PDF, render, zoom, rotate view | Electron + pdf.js | `render`, `cos`, `ui-egui/canvas` | Native | Open same corpus; verify rotation/zoom rendering |
| 2 | Search, text selection, copy, find | pdf.js search + text layer | `engine`, `render`, `ui-egui` | Native | Regression tests for Bangla, mixed Bangla/English, RTL/CJK |
| 3 | Page thumbnails, bookmarks, outline | Custom JS + pdf.js/pdf-lib | `ui-egui` panels, `engine::bookmarks`, `organize::outline` | Native | Preserve PuthiBook navigation expectations |
| 4 | Page editing: delete, rotate, reorder, insert, replace, merge | `src/pdf-ops.js` | `organize`, `engine` commands | Native | Verify existing PDF workflows and undo/redo |
| 5 | Split / extract pages | Not a core current workflow | `organize`, `pdfcraft-cli` | Native (additive) | Optional; no parity failure if absent |
| 6 | Add text, image stamps, shapes, links | pdf.js annotations + pdf-lib | `edit`, `annot`, `create` | Native + config | Verify Unicode/Bangla text insertion and image stamp geometry |
| 7 | Edit existing text content | Overlay-only via pdf.js; original remains | `edit` is thin for existing text editing; upstream README lists this as incomplete | Partial / Gap | Do not claim true replacement. Preserve honest overlay wording until engine capability and tests exist |
| 8 | Highlight, underline, strikeout, ink, notes, comments, shapes | pdf.js annotation editors + custom UI | `annot`, `engine::comments` | Native | Verify appearance parity and PDF round-trip |
| 9 | Form field detection, fill, flatten, export values | Custom form-fields JS + pdf-lib | `forms`, `js`, `engine`, `xfdf` | Native + verify | Preserve PuthiBook form workflow; verify JSON export compatibility or define replacement |
| 10 | OCR: Bengali + English | Local `tesseract.js`, bundled `ben` and `eng` | `ocr`: `ocrs` is unaccented Latin; external Tesseract allow-list exists, non-Latin not yet tested | Gap / high risk | Add PuthiBook Bengali OCR recognizer/add-on with bundled models and license review; require Bangla regression fixtures |
| 11 | OCR searchable text layer | `ocr-text-layer.js` with Bengali Unicode handling | `ocr`, `engine`, `fonts`, `craft-fonts` | Native + verify | Verify Bengali ToUnicode/search and text-layer positioning; no lost characters |
| 12 | Bangla Unicode and Bijoy legacy fonts | System font classification and separate fallback stacks | `fonts`, `craft-font-catalog`, `edit` Indic/text modules | Gap / verify | Preserve Bijoy fallback behavior; add Bangla shaping and legacy Bijoy regression tests |
| 13 | Digital signatures | Visual-only signature placement | `sign`: PAdES B-B/B-T, PKCS#12, CMS, validation, trust | Native core / Partial UI | Migrate visual signing; add real signing/validation workflow and clear UI distinction |
| 14 | Redaction | Rectangle overlay only; original text remains extractable | `redact` removes glyphs/images/vectors/XObjects/annotations/fields; `audit` checks faux redaction | Security blocker / improved native | Replace overlay-only behavior with true redaction; add confidentiality regression suite and audit check |
| 15 | Print | Custom print dialog + Electron print path | `print`, shared spooler, `ui-egui` print UI | Native | Verify page selection, scaling, and Windows print behavior |
| 16 | Export pages/PDF/images and form JSON | Custom JS workflows | `export` (HTML/Word/RTF); page-image export needs verification | Partial / verify | Keep existing image/PDF export workflows; map or add app-level commands |
| 17 | Document properties / metadata | pdf.js/pdf-lib metadata dialog | `organize` document info, `engine`, `ui-egui` dialogs | Native | Verify metadata read/write round-trip |
| 18 | PDF attachments | pdf-lib `/EmbeddedFiles` | `annot` file attachments, `organize::attachments` | Native | Verify add/open/export attachment flows |
| 19 | Encryption/password | Not a primary PuthiBook Windows feature | `crypt` (RC4/AES, revisions 2–6) | Native (additive) | Verify compatibility; do not regress open/save |
| 20 | Optimize/compress, accessibility checker | Not core current Windows features | `optimize`, `a11y` | Native (additive) | Optional product scope; no parity blocker |
| 21 | Auto-update | `electron-updater`, `src/updater.js`, `update-feed.js` | `apps/pdfcraft` update support via `craft-update`; upstream feed/policy not reusable as-is | Gap / adapt | Build PuthiBook update adapter honoring manual `workflow_dispatch` release policy and PuthiBook repository feed |
| 22 | Windows installer, PDF association, shell verbs | NSIS, `com.puthibook.app`, `PuthiBook.*` verbs, `build/installer.nsh` | `packaging/windows`: MSI/portable ZIP, install policy, signing scripts | Gap / decision | Decide MSI migration path; test upgrade/uninstall, ProgID/Open-with, shortcuts, and legacy key cleanup |
| 23 | User settings and profile continuity | Electron `%APPDATA%` + localStorage keys, user-data migration from PuthiFlow | `ui-egui/persist` and Rust config formats | Gap | Define one-time migration from legacy profile/settings; preserve user data and rollback |
| 24 | Manual production release policy | `workflow_dispatch` from `main`, version merge-back, signed Android gate | Upstream has its own release/nightly workflows | Must preserve PuthiBook policy | Do not copy upstream release workflow; adapt PuthiBook workflows and artifact verification |
| 25 | Android application | Kotlin/Compose + Rust snapshot `0.18.1` | Same engine lineage, upstream `0.23.1` | Separate track | Preserve Android; define canonical engine convergence plan separately |
| 26 | CLI / MCP / automation | Not a current PuthiBook Windows requirement | `pdfcraft-cli`, `automation` | Out of scope (optional) | Do not block Windows migration on agent features |

### 4.1 Security and correctness gates

The following are release blockers until regression evidence exists:

1. **Redaction:** test that marked text, images, annotations, and form values cannot be extracted after save and reopen; run faux-redaction audit.
2. **Digital signatures:** verify signature validity, trust display, and tamper detection; visually distinct UI for visual-only versus cryptographic signature.
3. **Bengali OCR/Bijoy:** test scanned Bangla, mixed Bangla/English, conjunct shaping, Bijoy legacy font fallback, and searchable text extraction.
4. **Saving:** verify atomic/incremental saves, unsaved-change close prompt, undo/redo after save, and crash recovery.
5. **Windows identity:** verify clean install, upgrade from current PuthiBook `1.4.20`, uninstall cleanup, PDF file association, and rollback.
6. **Updater integrity:** define feed ownership, release discovery, and signature/checksum verification; do not silently inherit Electron's `verifyUpdateCodeSignature: false`.

---

## 5. Module mapping: PuthiBook Windows → PdfCraft

| Current PuthiBook module | Current responsibility | Target PdfCraft / PuthiBook module | Migration action |
|---|---|---|---|
| `src/main.js` | Electron main process, window lifecycle, IPC, file I/O, OCR, update wiring | `apps/puthibook/src/{main,startup,single_instance,reopen,windows_manifest}.rs`, `pdfcraft-platform` | Reimplement app lifecycle natively; remove Electron-only concerns |
| `src/preload.js` | Context bridge API | None; direct Rust command/API boundary inside app | Delete bridge model; validate all file paths and external URLs in app layer |
| `src/ipc-security.js` | Sender trust, navigation allow-list, path auth | App-level command validation; `craft-docpath`; `ui-egui` link policy | Replace IPC trust model with native input validation and confined file policy |
| `src/external-url.js` | HTTPS-only external URL validation | `ui-egui` link handling + app URL policy | Keep strict HTTPS-only external-open behavior and tests |
| `src/index.html` | All UI markup, CSS tokens, icons, dialogs | `crates/ui-egui` (`chrome`, `canvas`, `panels`, `dialogs`, `theme`) + PuthiBook theme/assets | Port screens to egui; apply PuthiBook design tokens and branding |
| `src/renderer.js` | Viewer, editor modes, PDF.js/pdf-lib orchestration, editing flows | `crates/ui-egui` (`app`, `canvas`, `editing`, `tools`, `workflows`) + `engine` | Port workflows to engine commands; do not port DOM code |
| `src/pdf-ops.js` | Byte-level PDF operations | Split across `organize`, `edit`, `annot`, `forms`, `redact`, `sign`, `create`, `export`, `crypt`, `optimize` | Map each operation; delete duplicate byte-level implementations |
| `src/editor-geometry.js` | Viewport/page transforms | `geom`, `render`, `ui-egui/canvas` | Reuse engine geometry; add rotated-page regression tests |
| `src/stamp-overlay.js` | Image stamp move/resize/rotate | `ui-egui/canvas`, `edit`, `annot` | Map stamp overlay interactions to canvas overlay framework |
| `src/text-detect.js` | Text-zone boxes and line hit-testing | `render::text`, `ui-egui/canvas`, `engine` | Verify text hit-testing and Bangla line grouping |
| `src/form-fields.js` | Form field classification/normalization | `forms`, `xfdf`, `engine::field_table` | Verify detection, normalization, and export semantics |
| `src/mode-controller.js` | View/Editor state machine | `ui-egui` mode/workflow state | Rework as egui state; remove web-specific state |
| `src/undo-history.js` | Bounded byte-snapshot undo | `engine` history + `cos` copy-on-write edits | Replace snapshot model with engine history; verify bounded memory |
| `src/ocr-text-layer.js` | Invisible searchable OCR text layer | `ocr`, `engine::ocr`, `fonts`; PuthiBook extension for Bengali | Preserve Unicode/Bengali layer behavior with new engine tests |
| OCR handlers in `src/main.js` | Tesseract.js worker, language validation, page/byte caps | `crates/ocr` + proposed `crates/puthibook-bangla` | Implement recognizer/add-on; keep limits and fail-closed behavior |
| `src/atomic-write.js` | Temp-file + rename saves | `cos` save path | Confirm atomic/incremental save guarantees and crash behavior |
| `src/close-guard.js` | Unsaved-changes close decision | `engine` document state + `ui-egui` close/quit flow | Preserve Save/Discard/Cancel semantics |
| `src/updater.js`, `src/update-feed.js`, `src/update-feed.json` | Electron auto-update state machine and feed | `apps/puthibook` update module (PuthiBook-owned) | Reimplement feed/state machine for PuthiBook release channel |
| `src/shell-integration.js`, `build/installer.nsh` | HKCU verbs, installer cleanup, ProgID | `packaging/windows/*` | Adapt to PuthiBook packaging; include legacy cleanup and upgrade tests |
| `src/system-fonts.js` | Windows system font enumeration and Bangla/Bijoy classification | `craft-font-catalog`, PuthiBook Bangla helper | Verify installed Bangla/Bijoy fonts; preserve classification UI |
| `src/user-data-migration.js` | Copy legacy PuthiFlow profile | `apps/puthibook` migration adapter + `ui-egui/persist` | Design migration from Electron profile and versioned settings |
| `src/branding.js`, `src/branding-init.js`, `assets/brand/puthibook/**` | PuthiBook theme/branding | `ui-egui/theme`, `ui-egui/brand`, `apps/puthibook`, PuthiBook assets | Remove upstream ArtCraft/PdfCraft brand assets from PuthiBook-facing builds; keep attribution files |
| `src/ui/print-dialog/*` | Print dialog | `print`, `ui-egui` print workflow | Port print UI and verify Windows spooler |
| `tests/*.test.js`, `tests/e2e/*` | Jest/Playwright tests | `testkit`, Rust unit/integration tests, `egui_kittest` | Build parity suite first for security-critical and Bengali paths |
| `scripts/installer-smoke.ps1` | NSIS registry smoke test | `packaging/windows/*` tests | Rewrite for chosen PuthiBook installer; keep clean/upgrade/uninstall coverage |
| `android/**` | Android app + `0.18.1` Rust snapshot | Separate Android subproject | Preserve untouched in Windows foundation phase; plan engine convergence later |

### 5.1 PDF operation mapping detail

| PuthiBook operation (`src/pdf-ops.js`) | PdfCraft target |
|---|---|
| `getPageCount`, page metadata | `model` / `engine` |
| `mergePdfs`, `insertPdfPages`, `deletePage`, `replacePage`, `reorderPages` | `organize` + `engine` commands |
| `rotatePage`, `cropPages`, `setBackground` | `organize`, `edit` |
| `addImageStamp`, `imagesToPdf` | `create`, `edit`, `annot` |
| `readFormFields`, `flattenForm` | `forms`, `engine` |
| `addWatermarkText`, `addWatermarkImage`, `addHeaderFooter`, `addPageNumbers` | `edit` marks/added content |
| `setMetadata` | `organize` document info + `engine` |
| `addLinkAnnotation`, shapes, links | `annot`, `organize` |
| `applyRedaction` | `redact` (**security behavior changes from overlay to true redaction**) |
| `addBookmark`, `attachFileToPdf` | `organize` outline/attachments, `annot` |
| `setBackground`, image opacity | `edit` |
| `addFormField` | `forms` authoring |
| Search/redact | `redact` patterns/verification (do not port the incomplete stub implementation) |

---

## 6. Bengali and Bijoy preservation strategy

### 6.1 Non-negotiable product requirements

1. PuthiBook must continue to recognize Bengali text from scanned pages using the Bengali language pack and English as required.
2. PuthiBook must preserve Bijoy legacy font workflows separately from Unicode Bangla font fallback.
3. Bangla text insertion and rendering must be tested for conjuncts, matras, mixed Bangla/English lines, and searchable text-layer extraction.
4. Existing user-visible Bengali/Bangla labels and font choices must remain available in the migrated PuthiBook UI.

### 6.2 Technical approach

- Add a PuthiBook-owned recognizer/add-on under `crates/puthibook-bangla` (or an app-level OCR add-on if the upstream add-on contract remains stable) implementing PdfCraft's `ocr::Recognizer` trait with bundled `ben` and `eng` data.
- License-review bundled OCR models before redistribution; record attribution in `NOTICE`/`ATTRIBUTION.md`/`LICENSES.toml`.
- Reuse `pdfcraft-ocr` searchable-layer generation. Test that Bengali Unicode survives in `/ToUnicode` and text extraction without requiring a visible display font.
- Use PdfCraft font catalog and shaping infrastructure for Unicode Bangla; retain explicit Bijoy legacy font classification and fallback stack as a PuthiBook compatibility layer.
- Treat PdfCraft's existing `indic`/fonts support as **unverified** for PuthiBook until fixtures prove it.

### 6.3 Required regression fixtures

- Scanned Bengali page (printed and mixed layout).
- Scanned mixed Bangla/English page.
- Bangla conjunct-heavy text and punctuation.
- Bijoy-encoded legacy font document and Bijoy font fallback selection.
- Bengali searchable OCR result: search term found, extracted text contains expected Unicode, copy result is faithful.

---

## 7. Windows identity, packaging, and release constraints

1. **Branding:** all user-facing identity must be PuthiBook. Remove ArtCraft/PdfCraft logos and brand assets from the modified fork; retain MIT/Apache notices, `NOTICE`, `ATTRIBUTION.md`, and third-party attribution.
2. **appId / installation identity:** do not change `com.puthibook.app` or break existing installation continuity without a tested upgrade path. PdfCraft's MSI identity and upstream signing certificate are not reusable as PuthiBook identity.
3. **Installer choice:** PdfCraft uses Windows MSI + portable ZIP; current PuthiBook uses NSIS. This is a required owner decision. Whichever is selected must pass clean install, upgrade from `1.4.20`, shortcut/Start-menu, uninstall cleanup, and rollback checks.
4. **File association / shell verbs:** preserve PuthiBook PDF association behavior and clean up legacy `PuthiFlow.*` keys where required.
5. **Release workflow:** preserve PuthiBook's manual `workflow_dispatch` from `main`, version bump alignment, immutable tag, parallel Windows/Android builds, checksum verification, and fail-closed Android signing gate. Do not copy upstream `release.yml`.
6. **Signing:** the current Windows installer may be unsigned and updater signature verification is disabled. Phase 3 must define PuthiBook's Windows code-signing and update-integrity policy before production release.
7. **Licensing:** root project currently MIT, while PdfCraft is `MIT OR Apache-2.0`. Proposed migration target is to retain upstream `MIT OR Apache-2.0` terms and notices (requires owner approval; not decided by this spec).
8. **Android:** keep current Android applicationId (`io.github.puthibook.pdfcraft`), namespace (`io.github.artcraftandroid.pdfcraft`), signing secrets (`PDFCRAFT_*`), and attribution intact. Engine convergence from `0.18.1` toward `0.23.1` is a separate plan.

---

## 8. Phase 2 decisions required before Phase 3

| ID | Decision | Recommended option | Acceptance evidence |
|---|---|---|---|
| D1 | Licensing target | Keep `MIT OR Apache-2.0` with upstream notices | License review + root license/NOTICE update approved |
| D2 | Windows installer | MSI/portable based on PdfCraft packaging, only if upgrade checks pass; otherwise adapt NSIS | Install/upgrade/uninstall smoke on Windows |
| D3 | Installer identity & shell integration | Preserve `com.puthibook.app`, PuthiBook artifact names, and legacy key cleanup | Registry/ProgID test plan approved |
| D4 | Update feed policy | PuthiBook-owned feed + checksum/signature verification; keep manual release | Feed ownership + rollback plan approved |
| D5 | Bengali OCR implementation | PuthiBook recognizer/add-on with bundled `ben`/`eng` data | Bangla OCR fixtures + license attribution approved |
| D6 | Bijoy compatibility layer | PuthiBook-owned font classification/fallback extension | Bijoy/Unicode font regression suite passes |
| D7 | Android engine strategy | Preserve Android now; separate convergence ADR | Android CI/build unaffected |
| D8 | True redaction behavior | Adopt PdfCraft `redact`; no overlay parity shortcut | Faux-redaction audit + extraction tests pass |

---

## 9. Phase 3 entry gate

Phase 3 foundation work may begin only after D1–D8 are approved and the following are true:

- A migration branch/worktree exists with backup/checkpoint.
- A Windows smoke-test plan covers launch, open PDF, render, save, close-guard, and installer.
- Security gates for redaction and signature behavior are written as failing tests first.
- Bengali OCR/Bijoy fixtures are available or explicitly scheduled before feature restoration.
- No existing PuthiBook user data, Android code, or GitHub release configuration is overwritten without rollback instructions.
