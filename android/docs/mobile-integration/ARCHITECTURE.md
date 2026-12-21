# PuthiFlow Mobile — Architecture Document

## 1. System Architecture

### 1.1 High-Level Overview
PuthiFlow Mobile follows a Rust + Kotlin bi-layer architecture:

```
+----------------------+          +--------------------------+
|  Android UI Layer    |  Kotlin  |  Rust Engine Layer (UniFFI) |
|  (Jetpack Compose)   | <----->  |  (libpdfcraft_android.so)   |
|  - AppRoot.kt        |          |  - PDF rendering          |
|  - ViewerScreen.kt   |          |  - PDF editing            |
|  - HomeScreen.kt     |          |  - Annotations            |
|  - ViewModel (AppViewModel) |  |  - Forms & signatures    |
+----------------------+          |  - OCR & text recognition |
                                    |  - Page management        |
                                    |  - Export & save          |
                                    +--------------------------+
```

### 1.2 Component Breakdown

#### 1.2.1 Android UI Layer (Kotlin + Jetpack Compose)
- **Package**: `io.github.puthiflow.pdfcraft` (renamed from `io.github.artcraftandroid.pdfcraft`)
- **Activities**: `MainActivity.kt` — entry point, handles intents, permissions, activity lifecycle
- **UI**: All Compose-based screens:
  - `AppRoot.kt` — root container, snackbar, dialogs, tool management
  - `HomeScreen.kt` — home tab with recent/files/tools/search, bottom navigation
  - `ViewerScreen.kt` — PDF viewer with zoom, navigation, bars, tools
  - `Tools.kt` / `ToolScreens.kt` — tool selection and tool-specific screens
  - `ReadingMode.kt` — continuous vs single-page, night mode toggle
  - `Search.kt` — text search within PDF
  - `Edit.kt` / `FillSign.kt` — editing and form-filling interfaces
  - `PdfSheet.kt` / `PdfDialog.kt` — sheets and dialogs for actions
  - And 30+ other UI components

- **ViewModel**: `AppViewModel.kt` — state management, intent handling, business logic
  - Document lifecycle (open, close, save, save-a-copy)
  - Recent/stars/local file management
  - Tool state (current tool, selections, undo/redo history)
  - User preferences (theme, eInk mode, keep screen on)
  - Intent forwarding to other apps (share, print, open with)

- **Data Layer**: 
  - `Engine` — UniFFI-generated proxy to Rust native library
  - `AppModel.kt` (if exists) — intermediate data model
  - `thumbnails` — image generation for file thumbnails
  - `models` — OCR model containers

#### 1.2.2 Rust Engine Layer (UniFFI)
- **Package**: `pdfcraft_android` (cdylib + Kotlin bindings)
- **Generated bindings**: From `uniffi.toml` → Kotlin package `io.github.artcraftandroid.pdfcraft.core`
- **Core crates re-exported**:
  - `pdfcraft-engine` — session, document, command catalogue
  - `pdfcraft-render` — PDF rendering (pdf.js-like functionality via vello/wgpu)
  - `pdfcraft-edit` — text/image editing, page operations
  - `pdfcraft-annot` — annotations (notes, highlights, drawings)
  - `pdfcraft-forms` — interactive PDF forms
  - `pdfcraft-sign` — digital signatures, certificates
  - `pdfcraft-export` — PDF export, compression, format conversion
  - `pdfcraft-optimize` — PDF optimization, size reduction
  - `pdfcraft-ocr` — OCR via rten/ONNX models
  - `pdfcraft-create` — PDF creation from images, etc.
  - `pdfcraft-content` — PDF content inspection and manipulation
  - `pdfcraft-geom` — geometry types (kurbo integration)
  - `pdfcraft-a11y` — accessibility interfaces
  - `pdfcraft-audit` — document auditing and validation

- **Vendor Crates** (patched third-party):
  - `lopdf` — low-level PDF parsing/writing
  - `hayro`, `hayro-syntax` — PDF parsing
  - `hayro-jbig2`, `hayro-ccitt` — JBIG2 and CCITT encoding
  - `flate2` — deflate compression
  - `tiff` — TIFF support
  - `png`, `image` — image I/O
  - `icu_properties` — internationalization
  - `url`, `idna` — URI handling

#### 1.2.3 Native Bridge (UniFFI)
- **Interface definition**: `apps/pdfcraft-android/uniffi.toml`
- **Binding generation**: `cargo run --generate bindings`
- **Library mode**: cdylib (`libpdfcraft_android.so`)
- **Communication**: JNI via UniFFI-generated stubs
- **Safety**: Bounds-checked, typed data transfer across FFI

### 1.3 Data Flow

#### 1.3.1 PDF Opening Workflow
1. User selects PDF via system file picker (`MainActivity.onNewIntent`)
2. `vm.open(uri)` → `Engine.open(document_path)` or `Engine.open_bytes(bytes)`
3. Rust engine loads PDF, validates, extracts metadata
4. UniFFI returns `Result<Document>` to Kotlin
5. `AppViewModel.document` updated with loaded PDF
6. `ViewerScreen` renders first page
7. Thumbnails generated asynchronously

#### 1.3.2 Edit Workflow
1. User selects editing tool (e.g., text, image)
2. `vm.toolForFile(FileTool.Edit)` → sets current tool state
3. Compose overlay enters editing mode
4. User performs edits (text move, resize, etc.)
5. Each edit → `Engine.edit(...)` → Rust returns modified PDF bytes
6. `vm.document` updated with new bytes
7. Undo history snapshot captured (`undo-history` crate)
8. User taps "Save" → `vm.saveDocument()` → `atomic-write` temp file + rename

#### 1.3.3 Annotations Workflow
1. User selects annotation tool (highlight, note, etc.)
2. Compose interaction layer captures gesture/selection
3. `Engine.annotate(...)` → Rust processes annotation
4. Annotation data added to document's annotation list
5. Renderer re-draws annotations on next page render
6. Saved with document (incremental save or full rewrite)

#### 1.3.4 OCR Workflow
1. User initiates OCR on page image
2. `vm.ocrPage(pageIndex)` → sends request to Rust engine
3. Rust engine renders page to image, runs rten detection+recognition
4. Result: invisible text layer added to PDF
5. Text layer embedded as PDF annotations/overlays
6. Search and copy now work on previously scanned PDF

#### 1.3.5 Save/Export Workflow
1. User taps "Save" or "Save a Copy"
2. If "Save a Copy": `PdfcraftAssets` + `PdfDialog` → user selects path
3. `vm.saveCopy(path)` or `vm.saveDocument()`
4. Rust engine writes PDF bytes via `pdf-print` or `lopdf`
5. File written through main process (`atomic-write.js` pattern)
6. Undo history bounded and saved
7. `dirty` flag reset; document noted as saved

### 1.4 State Management

#### 1.4.1 AppViewModel State
```kotlin
// Key state fields (simplified)
val document: Document?  // Currently loaded PDF
val intents: List<Intent>  // Intents from other apps
val messages: List<SnackbarMessage>  // UI feedback
val busy: String?  // Loading status message
val passwordRequest: PasswordRequest?  // Open/save password prompt
val readOnlyPrompt: ReadOnlyRequest?  // Read-only PDF prompt
val linkPrompt: UrlPrompt?  // Link confirmation
val toolScreen: ToolScreen?  // Active tool UI (if any)
val signaturePad: SignaturePadInput?  // Signature capture
val certSign: CertificateSignRequest?  // Digital signing
val homeTab: HomeTab  // Current bottom nav tab
val eInkMode: Boolean  // E-ink mode toggle
val keepScreenOn: Boolean  // Keep screen on while reading
val selectedFiles: Map<String, FileRow>  // Multi-selection state
val gridView: Boolean  // Grid/list view toggle
val recentList: List<FileRow>  // Recent documents list
val starredRows: List<FileRow>  // Starred documents
val gridView: Boolean  // Grid/list view mode
```

#### 1.4.2 Rust Engine State
- Session-based (one active document at a time)
- Undo history: bounded byte snapshots (count + byte budget)
- Cached thumbnails and text layers
- OCR model state (loaded/unloaded)

### 1.5 Threading Model

- **Main (UI) thread**: Compose layout, user gestures, IPC to main process
- **Main process thread**: File I/O, OCR (rten inference), engine operations
- **Background threads**: Rust engine computations (rendering, editing, OCR)
- **Android renderer thread**: Canvas drawing, gesture handling
- **UniFFI**: Cross-thread safe (validated by generated bindings)

### 1.6 Initialization Sequence
1. `MainActivity.onCreate()` → `enableEdgeToEdge()` → `setContent(AppRoot)`
2. `PdfcraftApplication.engine` lazy-initialized via `scope.async { Engine.open() }`
3. Engine loaded on background IO thread
4. Kotlin `AppViewModel` created, observes engine results
5. `AppRoot` composes, shows home screen or viewer based on `vm.document`
6. System bar styling applied (transparent, PuthiFlow colors)
7. Motion scale read via `AppMotion.readSystem()` for E-ink mode
8. Incoming intents processed (`openFromIntent`, `onNewIntent`)

## 2. Integration Architecture

### 2.1 PdfCraft Android as Starting Foundation
The complete PdfCraft Android application (`apps/pdfcraft-android/`) serves as the architectural foundation. We:

- **Do not copy only the Android application directory** — use the full workspace
- **Preserve**: Kotlin + Jetpack Compose frontend, Rust PDF engine, UniFFI bridge, existing PdfCraft document and editing workflows, offline-first functionality
- **Independence**: Desktop (Electron) and mobile (Android) implementations remain independent where platform architectures differ

### 2.2 Repository Structure (Post-Integration)
```
pdfcraft-android/                           # Root workspace
├── Cargo.toml                              # Workspace root
├── rust-toolchain.toml                     # Rust 1.95+
├── clippy.toml                             # Lint config
├── ATTRIBUTION.md                          # Third-party attributions
├── ATTRIBUTION.toml                        # Attribution config
├── vendor/                                 # Patched third-party crates
├── apps/
│   └── pdfcraft-android/                   # Android app (the mobile base)
│       ├── Cargo.toml                      # App crate (meta)
│       ├── uniffi.toml                     # UniFFI interface
│       ├── android/                        # Android Gradle project
│       │   ├── app/
│       │   │   ├── src/                    # Kotlin source
│       │   │   │   └── main/
│       │   │   │   └── java/             # Java/Kotlin packages
│       │   │   │       └── io/github/puthiflow/pdfcraft/  # RENAMED package
│       │   │   │           ├── MainActivity.kt
│       │   │   │           ├── AppViewModel.kt
│       │   │   │           ├── ui/           # All Compose UI
│       │   │   │           ├── assets/        # Fonts, icons, models
│       │   │   │           └── res/           # Android resources
│       │   │   ├── build.gradle.kts        # Gradle config (updated)
│       │   │   ├── AndroidManifest.xml     # Updated package ID
│       │   │   └── proguard-rules.pro      # Updated if needed
│       ├── assets/                         # Fonts, icons, models, licences
│       └── bindgen/                        # Bindgen configuration
├── crates/                                 # 40+ Rust workspace crates
│   ├── engine/                             # Engine façade
│   ├── render/                             # PDF rendering
│   ├── edit/                               # PDF editing
│   ├── annot/                              # Annotations
│   ├── forms/                              # Interactive forms
│   ├── sign/                               # Digital signatures
│   ├── export/                             # PDF export/convert
│   ├── ocr/                                # OCR (rten models)
│   └── ... (30+ more)
├── docs/                                   # Documentation
│   └── mobile-integration/                 # This project's docs
└── assets/                                 # Root-level assets (app icon, etc.)
```

### 2.3 Platform Independence
- **Android**: Kotlin + Compose + Native Rust library via UniFFI/cargo-ndk
- **Desktop (Electron)**: Electron + pdf.js + pdf-lib (separate codebase)
- **Shared Rust crates**: Where possible, shared between platforms via `#[cfg(target_os = "android")]` vs `#[cfg(not(target_os = "android"))]` conditional compilation
- **No cross-platform UI framework**: Each platform uses its native stack (Compose vs Electron/React)

### 2.4 Offline-First Guarantee
- All PDF operations happen locally; no cloud dependencies
- OCR models bundled in assets (CC-BY-SA-4.0 licensed)
- File access user-directed via system pickers
- No real-time validation requiring external services (except update checks, which are opt-in)

## 3. UniFFI Interface Design

### 3.1 Current Interface (`uniffi.toml`)
```toml
# UniFFI bindings of the `pdfcraft_android` library.

[bindings.kotlin]
package_name = "io.github.artcraftandroid.pdfcraft.core"
cdylib_name = "pdfcraft_android"
```

### 3.2 Interface Stability
- **Do not modify UniFFI interface unless necessary** — the current interface has been validated by the existing Android app
- **Any changes require**: 
  1. Rust signature updates
  2. Re-run bindgen to generate new Kotlin bindings
  3. Update all call sites in Kotlin
  4. Test all affected features
- **Safe modifications** (no breaking changes):
  - Adding optional parameters
  - New enum variants (with defaults)
  - New functions (without removing existing ones)

### 3.3 Potential Interface Needs
If PuthiFlow requires new engine capabilities:
1. **Add to Rust crate** first (e.g., `pdfcraft-edit` for new editing operation)
2. **Expose via UniFFI** if Kotlin/UI needs direct access
3. **Or wrap in existing API** if the capability can be accessed through current bindings
4. **Document** any interface changes in the execution log

## 4. Dependency Management

### 4.1 Rust Dependencies (Workspace)
All crates are in the workspace at `Cargo.toml`. Key dependencies:

| Crate | Purpose | Version |
|---|---|---|
| pdfcraft-engine | Engine façade | 0.18.1 (workspace) |
| pdfcraft-render | PDF rendering | 0.18.1 |
| pdfcraft-edit | Editing operations | 0.18.1 |
| pdfcraft-annot | Annotations | 0.18.1 |
| pdfcraft-forms | Interactive forms | 0.18.1 |
| pdfcraft-sign | Digital signatures | 0.18.1 |
| pdfcraft-ocr | OCR functionality | 0.18.1 |
| pdfcraft-export | PDF export/conversion | 0.18.1 |
| pdfcraft-optimize | PDF optimization | 0.18.1 |
| pdfcraft-fonts | Font handling | 0.18.1 |
| pdfcraft-geom | Geometry (kurbo) | 0.18.1 |
| pdfcraft-model | Document model | 0.18.1 |
| pdfcraft-content | Content manipulation | 0.18.1 |
| pdfcraft-create | PDF creation | 0.18.1 |
| pdfcraft-organize | Page organization | 0.18.1 |
| pdfcraft-preflight | Preflight validation | 0.18.1 |
| pdfcraft-audit | Document auditing | 0.18.1 |
| pdfcraft-xfdf | XFDF format | 0.18.1 |
| pdfcraft-xfa | XFA format | 0.18.1 |
| pdfcraft-print | Print production | 0.18.1 |
| pdfcraft-a11y | Accessibility | 0.18.1 |
| pdfcraft-compare | Document comparison | 0.18.1 |
| pdfcraft-preflight | Preflight checks | 0.18.1 |
| pdfcraft-js | JavaScript bridge | 0.18.1 |
| pdfcraft-compare | Comparison | 0.18.1 |

### 4.2 Android-Specific Dependencies
From `build.gradle.kts`:
- `androidx.core:core-ktx`: Kotlin extensions
- `androidx.activity:activity-compose`: Activity-compose integration
- `androidx.lifecycle:lifecycle-runtime-compose`: Lifecycle handling
- `androidx.lifecycle:lifecycle-viewmodel-compose`: ViewModel with Compose
- `platform(androidx.compose.bom)`: Compose Bill of Materials
- `androidx.compose.ui`: Core UI
- `androidx.compose.ui.graphics`: Graphics primitives
- `androidx.compose.material3`: Material Design 3 components
- `kotlinx.coroutines.android`: Coroutines with Android support
- `androidx.exifinterface:exifinterface`: EXIF data handling
- `org.jna:jna`: Java Native Access for Rust-JNI

### 4.3 Third-Party Licenses (Documented)
- MPL-2.0 (UniFFI bindings, Mozilla)
- MIT (various Rust crates, JNA)
- Apache-2.0 (AndroidX, Lombok-free components)
- CC-BY-SA-4.0 (OCR models by Robert Knight)
- SIL OFL 1.1 (Inter font)
- BSD-3-Clause (Lucide icons)
- Foxit CMaps notice (vendor hayro-interpret)
- All licences listed in `ATTRIBUTION.md` and `ATTRIBUTION.toml`

## 5. Build Architecture

### 5.1 Build Pipeline
```
Gradle Tasks → cargo-ndk → Rust native library → UniFFI bindgen → Kotlin compilation → Android APK
```

### 5.2 Debug Build Workflow
1. `./gradlew assembleDebug`
2. Compiles Rust for each ABI in `rustAbis` (default: `arm64-v8a,x86_64`)
3. cargo-ndk builds `libpdfcraft_android.so` with release profile
4. UniFFI bindgen generates Kotlin bindings from the built library
5. Kotlin/Compose compilation to debug APK
6. APK installed on device/emulator

### 5.3 Release Build Workflow
1. `./gradlew assembleRelease`
2. Same pipeline as debug, but with minify/shrink enabled
3. Requires signing configuration (keystore)
4. Produces unsigned APK if no keystore (for F-Droid style)

### 5.4 ABI Strategy
- **Development**: `arm64-v8a` only ( fastest builds, most devices)
- **Staging**: `arm64-v8a, x86_64` (emulator support)
- **Production**: `arm64-v8a, armeabi-v7a, x86_64` (wide compatibility)
- **All ABIs**: `arm64-v8a, armeabi-v7a, x86_64, arm64-v8a` (full coverage)

### 5.5 Reproducible Builds
- `--remap-path-prefix` flags encode source paths (no build-dir paths in .so)
- `cargo-ndk` copies only needed symbols (strips dylibs from dependencies)
- Version tags locked via `--locked` flag
- Build hashes should be deterministic given same source

## 6. Configuration Migration Checklist

### 6.1 Package/Application ID
- [ ] Update `build.gradle.kts: namespace = "io.github.puthiflow.pdfcraft"`
- [ ] Update `AndroidManifest.xml: applicationId = "io.github.puthiflow.pdfcraft"`
- [ ] Update all `stringResource(R.string.*)` references that may hardcode strings
- [ ] Update `R.java` generation (automatic via Gradle)

### 6.2 Branding Assets
- [x] Use the canonical PuthiFlow mark (`assets/brand/puthiflow-mark.svg`) for the Android launcher icon
- [x] Render transparent 512 px PNG to `assets/app-icon/puthiflow/puthiflow-mark-512.png`
- [x] Use `puthiflow/puthiflow-mark-512.png` in `app/build.gradle.kts` for `drawable-nodpi/ic_launcher_tile.png`
- [x] Set adaptive launcher background to PuthiFlow Indigo 800 (`#0F1F4A`) and update Fastlane `icon.png`

### 6.3 Color System
- [ ] Update `ui/Theme.kt: pdfColors` data class with PuthiFlow palette
- [ ] Primary color: Replace Blue #147AF3 with PuthiFlow primary (design system decision)
- [ ] Accent color: Update matching throughout
- [ ] Surface, text, and background colors adjusted for PuthiFlow identity

### 6.4 String Resources
- [ ] Update `res/values/strings.xml` — all user-facing strings
- [ ] Change "PdfCraft" → "PuthiFlow" throughout
- [ ] Update about screen text
- [ ] Update error messages and toast notifications
- [ ] Update toolbar/ActionBar titles
- [ ] Update menu items and sheet labels

### 6.5 About Screen Metadata
- [ ] Update license acknowledgments (still credit PdfCraft/Rust authors)
- [ ] Update version display (PuthiFlow versioning scheme)
- [ ] Update third-party attributions
- [ ] Keep open-source notices current

### 6.6 Toolbar/Icons
- [ ] Update any hardcoded icon references
- [ ] Ensure Lucide icons (or PuthiFlow custom icons) are used consistently
- [ ] Update toolbar overflow menu labels
- [ ] Update tab labels (Home, Files, Tools, Search)

## 7. Security Architecture

### 6.1 Renderer Security (from desktop audit, preserved for mobile)
- `contextIsolation: true` — Node.js context isolated from renderer
- `nodeIntegration: false` — No Node.js `require` in renderer
- `sandbox: true` — Renderer sandbox enabled
- `webSecurity: true` — Chromium web security enabled
- CSP: `script-src 'self'`, no `unsafe-eval`
- Remote content blocked; navigation locked to entry document

### 6.2 IPC Security
- Every IPC channel validates its sender
- File reads/writes require paths handed over by user or OS
- Path traversal: `path.basename` + single-segment sanitisation
- Dialog options: whitelist of 4 properties, extension regex, 20-extension cap
- Navigation: `will-navigate` blocked outside `file://`; external links via `shell.openExternal` only

### 6.3 Permission Model
- User-directed file picks only (no arbitrary path access)
- Runtime permissions requested at point of use (camera, microphone, storage)
- Permission rationnale shown on first request
- Mic permission handled via `micPermission` activity result

### 6.4 Data Protection
- No sensitive data stored in APK or SharedPreferences unencrypted
- PDF content lives in renderer memory (capped at 32 MB)
- Saved files go through main process to user-chosen paths
- Undo history bounded by count and byte budget

### 6.5 Signature Verification (for releases)
- Electron desktop: unsigned, documented risk (not yet implemented for mobile)
- Android: release signing via keystore environment variable
- Debug builds use Android default debug keystore
- Unsigned releases possible via `pdfcraft.unsigned=true` gradle property
