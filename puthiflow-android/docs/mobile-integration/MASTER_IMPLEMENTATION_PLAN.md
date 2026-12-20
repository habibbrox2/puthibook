# PuthiFlow Mobile — Master Implementation Plan

## Overview
This document outlines the complete implementation plan for delivering PuthiFlow Mobile, a fully functional, production-ready Android PDF application based on the PdfCraft Android foundation. The application must preserve the complete PdfCraft feature set while applying PuthiFlow branding and adding Bengali language support.

## Current State Assessment

### PdfCraft Android Foundation (Verified)
- **Repository**: `F:\Development\Projects\PuthiFlow\puthiflow-android` (cloned from `https://github.com/bearcraft-studios/pdfcraft-android`)
- **Workspace**: 40+ Rust crates including engine, render, edit, annot, forms, export, OCR, etc.
- **Android App**: Kotlin + Jetpack Compose UI with UniFFI-generated Rust bindings
- **Build System**: Gradle + cargo-ndk for native library compilation
- **Current Version**: 0.18.1 (workspace version)
- **Target SDK**: 36, Minimum SDK: 29
- **Package ID**: `io.github.artcraftandroid.pdfcraft`

### Existing PuthiFlow (Desktop/Electron)
- Electron 30.5.1 application (`F:\Development\Projects\PuthiFlow`)
- Successfully passes 175/175 unit tests, 35/35 dev E2E, 39/39 packaged E2E
- Uses pdf.js, pdf-lib, tesseract.js for OCR
- Branding already audited and repaired (see PUTHIFLOW_BRANDING_AUDIT.md)

### Environment (ALIF-HOME)
- Java OpenJDK 17 available
- Git 2.56.0 available
- Android SDK/NDK: needs configuration
- Rust toolchain: needs verification
- cargo-ndk: needs verification
- Disk space: needs verification

## PdfCraft Feature Inventory

Every feature from the PdfCraft workspace must be preserved and integrated. See `FEATURE_PARITY_MATRIX.md` for the complete matrix.

### Core PDF Reading
- [ ] PDF opening and file import
- [ ] Recent documents and file management
- [ ] Continuous and single-page reading
- [ ] Reading mode and night mode
- [ ] Page navigation and zoom
- [ ] Text selection and text search
- [ ] Links, bookmarks, outlines, and attachments
- [ ] Read Aloud
- [ ] PDF metadata and document properties

### PDF Editing
- [ ] Existing text editing
- [ ] New text insertion
- [ ] Image insertion
- [ ] Image movement, resizing, and rotation
- [ ] Text and image manipulation
- [ ] PDF page content operations
- [ ] Editing state and save management

### Annotations
- [ ] Notes and comments
- [ ] Voice comments
- [ ] Highlighting
- [ ] Underlining
- [ ] Strikethrough
- [ ] Freehand drawing
- [ ] Shape snapping
- [ ] Text annotations

### Forms and Signatures
- [ ] Interactive PDF forms
- [ ] Form field editing and filling
- [ ] Fill & Sign
- [ ] Text and mark insertion
- [ ] Drawn and imported signatures
- [ ] Digital ID and certificate-based signing

### Page and Document Management
- [ ] Page insertion
- [ ] Page deletion
- [ ] Page rotation
- [ ] Page reordering
- [ ] Page cropping
- [ ] PDF merging and combining
- [ ] PDF compression
- [ ] Password protection
- [ ] PDF creation from supported sources
- [ ] PDF scanning and image import
- [ ] Export to supported document and image formats

### Other Capabilities
- [ ] OCR and text recognition
- [ ] Quick toolbar customization
- [ ] File sharing and printing
- [ ] Save and Save a Copy
- [ ] Undo and redo
- [ ] Background saving
- [ ] Any additional feature found in the source repository

## PuthiFlow Branding Changes

### Product Identity
- **Application Name**: PuthiFlow
- **Launcher Icon**: PuthiFlow mark (SVG -> multi-resolution PNG/ICO)
- **Splash Screen**: PuthiFlow branded
- **Package/Application ID**: `io.github.puthiflow.pdfcraft`
- **Theme and Color System**: PuthiFlow color palette (replace Blue #147AF3 with PuthiFlow primary)
- **Typography**: Inter font (already present, may need Bengali supplement)
- **About Screen**: PuthiFlow metadata and version info
- **App Metadata**: Updated release information
- **User-Facing Strings**: All strings renamed/translated to PuthiFlow
- **Release Metadata**: PuthiFlow versioning scheme

### Branding Assets Checklist
- [ ] Application name in res/values/strings.xml
- [x] Launcher icon (ic_launcher_tile, adaptive icon; PuthiFlow mark)
- [ ] App icon for notifications
- [ ] Splash screen image
- [ ] Toolbar/Action bar colors
- [ ] Status bar coloring
- [ ] About screen text and imagery
- [ ] Release metadata in manifest
- [ ] All user-facing strings in strings.xml
- [ ] Licences attributions updated (still credit PdfCraft/Rust authors)
- [ ] Brand colors in Theme.kt (pdfColors data class)

## Bengali and Bangladesh Compatibility

### Unicode Rendering
- [ ] Bengali Unicode support in PDF rendering
- [ ] Complex-script shaping validation
- [ ] Font fallback chain for Bengali

### Font Handling
- [ ] Current: Inter font (Latin-only)
- [ ] Required: Bengali-capable font (e.g., Nitrosymb, SolaimanLipi, or Google's Bangla font)
- [ ] Font embedding in PDFs
- [ ] System font detection

### OCR Model
- [ ] Current: rten models trained on HierText (English-only)
- [ ] Required: Bengali-capable OCR model investigation
- [ ] Options: 
  - Train/adapt existing rten model for Bengali
  - Use a separate Bengali OCR engine (e.g., Tesseract with Bangla)
  - Keep existing Latin OCR and document limitation
- [ ] **Decision**: Document current Latin OCR limitation; investigate Bengali OCR separately

### Text Extraction and Search
- [ ] Bengali text layer preservation
- [ ] Search across Bengali PDF content
- [ ] Copy and paste Bengali text

### Testing
- [ ] Test with representative Bengali PDF samples
- [ ] Validate fonts and rendering on device
- [ ] Document any limitations

## Architecture and Integration Strategy

### Starting Point
- Use the complete PdfCraft Android application as the foundation
- **Do not copy only the Android application directory** — use the full workspace
- Preserve: Kotlin + Jetpack Compose frontend, Rust PDF engine, UniFFI native bridge, existing PdfCraft document and editing workflows, offline-first functionality

### Key Directories to Preserve
- `android/` — complete Android app source
- `crates/` — all Rust workspace crates
- `assets/` — fonts, icons, models, licences
- `uniffi.toml` — UniFFI interface definition
- `apps/pdfcraft-android/bindgen/` — bindgen configuration

### Integration Approach
1. **Fork/clone PdfCraft Android** as the base
2. **Apply branding changes** to Android resources and strings
3. **Add Bengali font** and reconfigure text handling
4. **Investigate Bengali OCR** and add model if viable
5. **Update package/application ID** in build configuration
6. **Update Gradle/Maven** configuration for product identity
7. **Test all features** and fix any regressions
8. **Build and release** configuration

### Repository Strategy
- Maintain PuthiFlow-specific branches/overlays
- Keep desktop (Electron) and mobile (Android) implementations independent where platform architectures differ
- Share Rust workspace where possible, with platform-specific conditional compilation
- Use feature branches for each major change area

## Dependency and Toolchain Matrix

| Dependency | Purpose | Status |
|---|---|---|
| Rust 1.95+ | Engine compilation | Verify availability |
| cargo-ndk | Android native lib builds | Verify availability |
| Gradle 8.x+ | Android build | Verify availability |
| Kotlin 1.9+ | Compose UI | Verify availability |
| Android SDK 37 | Compile target | Verify/install |
| Android NDK 29+ | Native toolchain | Verify/install |
| UniFFI 0.32.2 | Rust-Kotlin bindings | Verified in build.gradle |
| ocrs 0.13.1 | OCR engine | Verified (English-only) |
| rten 0.26.0 | ONNX runtime for OCR | Verified |
| Inter font | UI typography | Verified (Latin only) |
| JNA | Rust-JNI bridge | Verified |

## Branding Migration Plan

### Phase 1: Resource Updates
1. Use the PuthiFlow mark (`assets/app-icon/puthiflow/puthiflow-mark-512.png`, rendered from the canonical `assets/brand/puthiflow-mark.svg`) for the launcher icon
2. Update `fonts/` directory with PuthiFlow font (Inter + Bengali supplement)
3. Update `res/values/strings.xml` with PuthiFlow strings
4. Update `AndroidManifest.xml` applicationId and metadata
5. Update `build.gradle.kts` namespace and applicationId
6. Update `proguard-rules.pro` if needed

### Phase 2: Code Updates
1. Update `Theme.kt` color palette (pdfColors data class)
2. Update `Strings.kt` references (if code reads strings by ID)
3. Update `AppRoot.kt` and `HomeScreen.kt` string references
4. Update all `stringResource()` calls in Compose UI
5. Update `ViewerScreen.kt` and viewer-related strings
6. Update `AppViewModel.kt` strings if any

### Phase 3: Metadata Updates
1. Update `about` screen content
2. Update release metadata in manifest
3. Update any hardcoded references to "PdfCraft"

## Bengali Support Strategy

### Font Strategy
1. **Primary**: Add SolaimanLipi or Nitrosymb Bengali font to `assets/fonts/`
2. **Fallback**: Keep Inter for Latin, add Bengali font for Bangla script
3. **Embedding**: Ensure PDF text extraction embeds the Bengali font
4. **Configuration**: Update Theme.kt pdfColors and typography if needed

### OCR Strategy
1. **Current Limitation**: Document that rten models are English-trained
2. **Investigation**: Try Tesseract with Bangla model or train rten model on Bengali corpus
3. **Workaround**: If no Bengali OCR is viable, keep Latin OCR and mark limitation explicitly
4. **Testing**: Acquire sample Bengali PDFs and test rendering/extraction

### Shaping and Rendering
1. HarfBuzz/Graphite integration for complex-script shaping
2. System Bengali font detection
3. PDF text layer generation with proper Bangla conjunct formation

## Security and License Audit

### Licensing Requirements
- MPL-2.0 (UniFFI bindings)
- MIT (various Rust crates)
- Apache-2.0 (AndroidX, JNA, etc.)
- CC-BY-SA-4.0 (OCR models)
- SIL Open Font License 1.1 (Inter font)
- BSD-3-Clause (Lucide icons)
- Foxit license notice (vendor crate)
- All licences must be included in `assets/licences/` and referenced in About screen

### Security Improvements (from desktop audit)
- URL validation before opening (already in PdfCraft)
- Safe save/write workflows
- Permission restrictions handling
- Encrypted PDF support
- Digital signature certificate verification

### File Access Security
- User-directed file picks only
- Path sanitization via IPC
- No arbitrary file system access
- Sandboxed renderer context

## Performance Optimization

### Build Strategies
- **Initial**: ARM64 only (`arm64-v8a`) for fast iteration
- **Release**: All relevant ABIs (`arm64-v8a, armeabi-v7a, x86_64`)
- **Parallelism**: Control Gradle and Rust parallelism per available RAM
- **Incremental**: Use cargo-ndk incremental builds where possible

### Runtime Performance
- [ ] Startup time optimization
- [ ] PDF opening time (benchmark vs PuthiFlow)
- [ ] Rendering latency (page turn, zoom)
- [ ] Memory usage (cap at 32 MB as in desktop)
- [ ] Image cache management
- [ ] Large PDF behavior (test with 100+ page documents)
- [ ] Background saving performance
- [ ] UI responsiveness under load
- [ ] Battery and CPU usage profiling

## Testing Strategy

### Static Validation
- [ ] Kotlin compilation
- [ ] Rust compilation (all targets)
- [ ] Formatting and linting (cargo fmt, clippy)
- [ ] Dependency verification (cargo tree --instability, gradle dependency Inspection)
- [ ] License checks (all third-party licences accounted for)
- [ ] Manifest and permission review

### Automated Tests
- [ ] Rust unit and integration tests (cargo test)
- [ ] UniFFI API tests (generated Kotlin test code)
- [ ] Android unit tests (JUnit, mocking)
- [ ] UI tests with Compose test rule (where feasible)
- [ ] PDF operation regression tests (open, navigate, edit, save)
- [ ] File lifecycle tests (open, edit, save, close, reopen)

### Functional Tests (Feature Parity Matrix)
Verify every feature in `FEATURE_PARITY_MATRIX.md`

### Device Tests
- [ ] Use real Android device when available
- [ ] Otherwise use emulator and report limitations
- [ ] Test on ARM64 device (primary)
- [ ] Test on x86_64 emulator (fallback)

### Build Tests
- [ ] Debug build (installs and launches)
- [ ] Release build (unsigned, verifiable)
- [ ] ARM64 native library (.so)
- [ ] APK packaging (debug and release)
- [ ] Installation and launch
- [ ] PDF open, edit and save workflows
- [ ] Crash and error handling

## Release Pipeline

### Build Commands
1. `./gradlew assembleDebug` — Debug APK, ARM64 only initially
2. `./gradlew assembleArm64Release` — Release APK, ARM64
3. `./gradlew assembleX86Release` — x86_64 release (emulator)
4. `./gradlew assembleArmeabiV7aRelease` — armeabi-v7a release (wide compatibility)

### Signing Configuration
- **Debug**: Android debug keystore (auto-generated)
- **Release**: Requires PDFCRAFT_KEYSTORE environment variable (or PUTHIKEYSTORE for PuthiFlow)
- **Unsigned**: `pdfcraft.unsigned=true` gradle property for F-Droid-style builds

### Release Checklist
- [ ] Unique application ID set
- [ ] Version and version code configured
- [ ] App icon and branding verified
- [ ] Release build type configured
- [ ] Signing configuration verified (or documented as pending)
- [ ] Manifest permissions reviewed
- [ ] Network access requirements documented
- [ ] Privacy and data handling documented
- [ ] Open-source notices included
- [ ] Dependency licenses documented
- [ ] APK integrity verified (SHA-256)

## Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Rust compilation failures | Blocks all builds | Maintain clean workspace; test compiles after each change |
| Bengali OCR not viable | Feature deferred | Document limitation; keep Latin OCR working |
| Branding inconsistencies | Poor product identity | Rigorous string/resource audit; automated checks |
| API surface changes from UniFFI | Breaking changes | Freeze UniFFI interface; test after each crate update |
| Gradle/cargo-ndk version mismatch | Build failures | Pin versions in build.gradle.kts and rust-toolchain.toml |
| Missing font support on devices | Text fallback issues | Bundle fonts in APK; test on target devices |
| Signature verification failures | Release blocking | Test with debug builds first; document signing requirements |

## Phase-wise Tasks and Acceptance Criteria

### Phase 1: Foundation & Branding (Weeks 1-2)
- [ ] Clone/reorganize PdfCraft Android foundation
- [ ] Apply initial PuthiFlow branding (icon, strings, colors)
- [ ] Update package/application ID
- [ ] Basic debug build compiles and launches
- **Acceptance**: `./gradlew assembleDebug` succeeds; app launches with PuthiFlow name

### Phase 2: Bengali Support (Weeks 3-4)
- [ ] Add Bengali font to assets
- [ ] Test Bengali Unicode rendering in PDFs
- [ ] Investigate and implement OCR if viable
- **Acceptance**: Bengali PDFs render correctly; text extraction works for supported fonts

### Phase 3: Feature Parity (Weeks 5-12)
- [ ] Verify all PdfCraft features work in Android context
- [ ] Test editing, annotations, forms, signatures
- [ ] Test page management (insert, delete, rotate, reorder)
- **Acceptance**: All features from FEATURE_PARITY_MATRIX.md verified or documented as limited

### Phase 4: Performance & Polish (Weeks 13-16)
- [ ] Profiling and optimization
- [ ] Large PDF testing
- [ ] Memory usage validation
- [ ] Build pipeline finalization
- **Acceptance**: Debug and release builds stable; performance within targets

### Phase 5: Release Validation (Weeks 17-20)
- [ ] Release build verification
- [ ] Signing configuration complete or documented
- [ ] All tests passing
- **Acceptance**: Release-ready artifact produced; handoff documentation complete

## Documentation Files to Create/Update

- `docs/mobile-integration/MASTER_IMPLEMENTATION_PLAN.md` — This document
- `docs/mobile-integration/FEATURE_PARITY_MATRIX.md` — Feature tracking matrix
- `docs/mobile-integration/ARCHITECTURE.md` — System architecture
- `docs/mobile-integration/SECURITY_AND_LICENSE_AUDIT.md` — Security findings
- `docs/mobile-integration/TEST_STRATEGY.md` — Testing plan
- `docs/mobile-integration/EXECUTION_LOG.md` — Execution log (this will be updated during work)
- `docs/mobile-integration/HANDOFF.md` — Final handoff documentation

## Next Steps

1. **Immediate**: Create the feature parity matrix
2. **Short-term**: Apply branding changes and verify debug build
3. **Medium-term**: Implement Bengali support (font + OCR investigation)
4. **Long-term**: Complete feature parity testing and release validation
