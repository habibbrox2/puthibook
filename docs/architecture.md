# Architecture Notes

> Filled from source code and the existing documents on 2026-12-19. The detailed
> engineering document is `docs/architecture/PUTHIFLOW_PDF_ARCHITECTURE.md`;
> the engine comparison is `docs/architecture/PDF_ENGINE_EVALUATION.md`.

## Workspace boundary (single repo)
- PuthiBook uses **one Git repository** for both Windows desktop and Android apps.
- Desktop Electron app lives at repo root (`src/`, `assets/`, `tests/`, `scripts/`).
- `android/` is the Android subproject (Rust/Gradle) inside the same repo (not a separate Git repo).
- Desktop and Android share product/brand direction. Build/test CI for Android runs through the `build-android` job in `.github/workflows/production-release.yml`, while production releases are unified in `.github/workflows/production-release.yml`: Windows and Android release jobs run in parallel and publish to the same GitHub Release.

## Project purpose
PuthiBook is a secure, lightweight PDF reader and editor for Windows and
Android: view, annotate, fill forms, OCR scanned pages, and perform page-level
structural edits (merge, insert, replace, delete, rotate, crop, background,
reorder).

## Technology stack and runtime
- Electron 30.5.1 (Chromium renderer + Node main process), Windows x64.
- pdf.js 4.10.38 (vendored in `src/vendor/pdfjs`) for rendering, search and
  annotation editors.
- pdf-lib 1.17.1 (vendored in `src/vendor/pdf-lib`) for structural edits, image
  stamps, metadata, forms and OCR text layers.
- tesseract.js 7 in the main process for OCR (`ben` + `eng` shipped in `assets/ocr`).
- React 18 components exist in `src/components/` but are not wired into `src/index.html`.
- Node 24 is used for development and CI.

## Entry points and application startup
- `src/main.js` - Electron main process: window lifecycle, IPC handlers, file
  authorization, updater, shell integration.
- `src/preload.js` - contextBridge API (`puthiflowApi`) exposed to the renderer.
- `src/index.html` + `src/renderer.js` - the single renderer document and the
  application logic (loaded as an ES module).
- Startup: `app.whenReady()` -> `createWindow()` -> `loadFile(index.html)`;
  launch files arrive through command-line args or `second-instance`.

## Major modules and boundaries
| Module | Role |
|---|---|
| `src/main.js` | Main process, IPC, file I/O, OCR, updater wiring |
| `src/preload.js` | Narrow, validated renderer bridge |
| `src/ipc-security.js` | Sender trust, navigation policy, path allowlist |
| `src/renderer.js` | UI, pdf.js viewer, editing flows, undo/redo |
| `src/pdf-ops.js` | Pure bytes-in/bytes-out PDF operations (including outlines, embedded-file attachments and image stamps) |
| `src/editor-geometry.js` | Viewport/page coordinate transforms, rect math |
| `src/stamp-overlay.js` | Image-stamp geometry (move/resize/rotate) |
| `src/text-detect.js` | Text-zone boxes and line hit-testing |
| `src/form-fields.js` | Form field classification/normalization |
| `src/mode-controller.js` | View/Editor state machine |
| `src/ocr-text-layer.js` | Invisible searchable text layer |
| `src/undo-history.js` | Bounded byte-snapshot history |
| `src/atomic-write.js` | Temp-file + rename saves |
| `src/close-guard.js` | Unsaved-changes close decision |
| `src/updater.js` | electron-updater state machine |
| `src/shell-integration.js` | HKCU Explorer verbs via reg.exe |

## Data model and persistence
- One active document at a time; PDF bytes live in renderer memory
  (`state.sourceBytes` is capped at 32 MB) and are serialized with pdf.js
  `saveDocument()` or pdf-lib.
- No database. Saved files go through the main process to user-chosen paths.
- Undo history keeps full byte snapshots (bounded by count and a byte budget).
- Settings: localStorage (sidebar, editor tool), HKCU registry (shell verbs),
  electron-updater state.

## External services and integrations
- GitHub Releases as the auto-update feed (`electron-updater`); no cloud
  storage, sync or collaboration.
- OCR is fully local; language data is bundled.

## Build, test, and validation commands
| Command | Purpose |
|---|---|
| `npm start` | Run the app in development |
| `npm test` | Jest suite (`tests/`) |
| `npm run lint` | ESLint |
| `npm run make` | Portable package (electron-packager) |
| `npm run dist` | NSIS installer (electron-builder) |
| `npm run verify:ocr` | OCR text-layer check |
| `node scripts/pdf-verify.mjs` | pdf.js engine check |
| `node scripts/pdf-ops-verify.mjs` | Real pdf-lib operation checks |
| `node scripts/e2e-smoke.mjs` | Windows E2E smoke test (needs the Electron binary) |
| `node scripts/make-editor-corpus.mjs` | Generate the editor test corpus |

## Deployment and operations
- Manual `workflow_dispatch` release from `main` only
  (`.github/workflows/production-release.yml`): version bump in `package.json`
  and `android/android/gradle.properties` (version + versionCode),
  immutable tag, parallel Windows portable/NSIS builds and signed Android APK
  builds, asset verification, GitHub Release, temporary branch cleanup.
  After a verified stable release the workflow fast-forwards `main` to the
  release commit, so the bumped version never lags behind the latest tag
  (prereleases stay off main).
- Artifacts: NSIS installer, `latest.yml`, `.blockmap`, portable ZIP, signed
  Android APKs (`puthibook-android-<version>.apk` and
  `puthibook-android-<version>-armeabi-v7a.apk`), `SHA256SUMS.txt`.
- Android release signing requires repository secrets
  `PDFCRAFT_KEYSTORE_BASE64`, `PDFCRAFT_KEYSTORE_PASSWORD`,
  `PDFCRAFT_KEY_ALIAS`, `PDFCRAFT_KEY_PASSWORD`; a production release fails
  rather than shipping a debug-signed APK when they are missing.
- CI (`.github/workflows/ci-cd.yml`) runs lint, Jest and a Windows updater build
  smoke test on pushes/PRs to `main`/`clean-main`. Android releases are built by
  the `build-android` job in `.github/workflows/production-release.yml`,
  dispatched manually from `main`.

## Security and compatibility constraints
- Renderer: `contextIsolation`, `sandbox`, no Node integration, strict CSP, no
  remote content; navigation locked to the entry document.
- Every IPC channel validates its sender; file reads/writes require paths
  handed over by the user or OS.
- Installers and updates are currently unsigned and updater signature
  verification is disabled - a documented, owner-level risk.
- Electron 30 is outside its support window; the upgrade is a planned
  migration (PR-006 in the readiness plan).
- pdf.js cannot rewrite existing text content: "Edit text" adds an overlay and
  the original text remains. Multiple overlays per page are tracked so an
  edited line can be updated or removed again in the same session.
- Editor content tools: Add text/Note/Edit text use pdf.js freeText annotations;
  bookmarks and embedded file attachments are written as real PDF objects by
  `src/pdf-ops.js`. Rich-text styling beyond pdf.js' native size/color fields is
  applied in the editor session (CSS/inline styling) and is not persisted across
  save/reopen.

## Open questions
- Code-signing certificate and updater trust model (owner decision).
- Electron upgrade plan and compatibility with the vendored pdf.js/pdf-lib.
- Bangla text shaping (pdf-lib does not shape conjuncts; text layers are correct,
  visual shaping is limited).
