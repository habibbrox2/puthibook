# PuthiFlow Mobile — Test Strategy

## 1. Testing Philosophy
PuthiFlow Mobile follows a layered testing strategy mirroring the PdfCraft quality gates. Every feature must have working implementation and meaningful error handling. No mock-only or UI-only features without functional backend integration.

## 2. Static Validation

### 2.1 Rust Compilation
| Check | Command | Expected |
|---|---|---|
| Workspace compile | `cargo check --locked -p pdfcraft-android` | Success, no errors |
| Android target compile | `cargo check --locked -p pdfcraft-android --target aarch6e-unknown-linux-android` | Success (on ARM64 host) |
| clippy lint | `cargo clippy --locked -p pdfcraft-android --all-targets` | Zero errors (allowlisted warnings only) |
| Format check | `cargo fmt -- --check` | Files formatted per `rustfmt.toml` |

### 2.2 Kotlin Compilation
| Check | Command | Expected |
|---|---|---|
| Debug compile | `./gradlew assembleDebug` | Success, ARM64 APK produced |
| Release compile | `./gradlew assembleRelease` | Success (unsigned if no keystore) |
| Lint checks | `./gradlew lintDebug` | 0 errors (12 existing warnings accepted) |

### 2.3 Dependency Verification
| Check | Command | Expected |
|---|---|---|
| Dependency tree | `cargo tree --instability` | No unexpected/circular deps |
| License check | `cargo license` | All licences accounted for |
| Manifest review | `./gradlew manifestDebug` | Correct applicationId, versionCode, versionName |
| Permission review | AndroidManifest.xml audit | Only required permissions declared |

### 2.4 Formatting and Linting
- `cargo fmt` on all Rust sources before commit
- `cargo clippy` with allowlist for project-specific warnings
- `./gradlew lint` with zero new errors

## 3. Automated Tests

### 3.1 Rust Unit and Integration Tests
| Test Type | Command | Coverage |
|---|---|---|
| Engine unit tests | `cargo test --locked -p pdfcraft-engine` | All engine commands tested |
| OCR integration tests | `cargo test --locked -p pdfcraft-ocr` | OCR pipeline tests |
| Annotate tests | `cargo test --locked -p pdfcraft-annot` | Annotation workflows |
| Edit tests | `cargo test --locked -p pdfcraft-edit` | Text/image edit operations |
| Full workspace test | `cargo test --locked --workspace` | All test binaries run |

### 3.2 UniFFI API Tests
| Test Type | Command | Description |
|---|---|---|
| Bindgen generation | `cargo run --quiet -p pdfcraft-android-bindgen -- generate apps/pdfcraft-android/uniffi.toml --language kotlin --out-dir .` | Generates Kotlin bindings |
| Bindgen validation | Run generated tests; verify API surface | All UniFFI functions have Kotlin stubs |
| Cross-version compat | Test bindgen output against multiple cargo versions | API stability |

### 3.3 Android Unit Tests
| Test Type | Command | Description |
|---|---|---|
| Java/KUnit tests | `./gradlew testDebugUnitTest` | JUnit tests in `android/test/` |
| ViewModel logic tests | Unit test ViewModel state transitions | Business logic without UI |
| IPC validation tests | Test sender validation on all channels | Security boundaries |

### 3.4 UI Tests (Compose Test Rule)
| Test Type | Command | Description |
|---|---|---|
| Home screen composition | `androidx.compose.ui test` | AppRoot renders without crash |
| Viewer screen basics | `androidx.compose.ui test` | PDF viewer opens, page turn works |
| Tool selection flow | `androidx.compose.ui test` | Tool carousel opens, tool selected |
| Save workflow test | `androidx.compose.ui test` | Save → file picker → document persists |
| Bengali text rendering test | Custom | Bangla text displays correctly in PDF viewer |

### 3.5 PDF Operation Regression Tests
| Test | Description | Pass Condition |
|---|---|---|
| Open PDF | Load a sample PDF from assets | First page renders non-blank |
| Page navigation | Next/prev page buttons | Page count changes correctly |
| Zoom operations | Zoom in/out/fit width | Scale factor changes; canvas repaints |
| Text search | Find text within PDF | Search highlights occurrences |
| Save document | Save as new path | File exists at new path; reopen works |
| Undo/redo | Perform edit, undo, redo | State reverts/progresses correctly |
| Rotate page | Rotate 90°/180°/270° | Page orientation changes; content repositioned |
| Combine PDFs | Merge two PDFs | Resulting PDF has combined page count |

### 3.6 File Lifecycle Tests
| Test | Description | Pass Condition |
|---|---|---|
| Open from intent | Another app shares PDF to PuthiFlow | PDF opens in viewer |
| Save a copy | User saves document to new location | New file created at user-chosen path |
| Share file | User shares current PDF | System share sheet opens; PDF attached |
| Print PDF | User prints current document | Print dialog opens; printable PDF generated |
| Close and reopen | Close doc, reopen later | Document state preserved (unsaved changes prompt) |

### 3.7 Emulator Device Tests
| Configuration | Notes |
|---|---|
| ARM64 emulator | Primary test device (matches `arm64-v8a` ABI) |
| x86_64 emulator | Fallback for x86_64 ABI compatibility |
| API level 29+ | Minimum SDK 29; test on API 33 and API 37 |
| Portrait/landscape | Test both orientations |
| Light/dark mode | Verify both color schemes |
| Landscape PDFs | Test landscape-oriented PDF documents |

## 4. Functional Tests (Feature Parity Matrix)

Every feature from `FEATURE_PARITY_MATRIX.md` must have a functional test. Test results are recorded in the execution log.

### 4.1 Core Reading Tests
- [ ] PDF opens from file picker
- [ ] Recent documents list populated
- [ ] Single-page and continuous mode toggled
- [ ] Night mode (dark) activated
- [ ] Page navigation (next/prev) works
- [ ] Zoom in/out/fit width functional
- [ ] Text selection highlights text
- [ ] Text search finds and highlights matches
- [ ] Links navigate correctly (or open appropriate target)
- [ ] Bookmarks visible and navigable
- [ ] Outlines/outline tree displays
- [ ] Read Aloud plays audio (or gracefully handles missing audio)

### 4.2 Editing Tests
- [ ] Text editing overlay opens
- [ ] New text inserted at cursor position
- [ ] Image placed on page, movable
- [ ] Image resizable by drag handles
- [ ] Image rotatable via rotation handle
- [ ] Text/position/size changes saved on save
- [ ] Undo reverts last edit
- [ ] Redo re-applies reverted edit

### 4.3 Annotation Tests
- [ ] Highlighting selected text
- [ ] Underlining selected text
- [ ] Strikethrough selected text
- [ ] Freehand drawing with finger/stylus
- [ ] Shape snapping (rectangle/circle to geometric)
- [ ] Text annotation (note/comment) placed on page
- [ ] Voice comment recorded and attached
- [ ] Annotations visible on reopen

### 4.4 Forms and Signatures Tests
- [ ] PDF form fields detected and displayed
- [ ] Text fields accept input
- [ ] Checkbox/radio button selection works
- [ ] Fill & Sign: text insertion at cursor
- [ ] Drawn signature using signature pad
- [ ] Imported signature image placed on page
- [ ] Digital ID certificate selection
- [ ] Certificate-based signing validates
- [ ] Signed document marked as certified

### 4.5 Page Management Tests
- [ ] Page inserted before/after/end
- [ ] Page deleted (with last-page guard)
- [ ] Page rotated 90°/180°/270°/360°
- [ ] Pages reordered by drag
- [ ] Page cropped to custom size
- [ ] PDF merged from two documents
- [ ] PDF compressed (size reduced)
- [ ] Password-protected PDF opens with password
- [ ] PDF saved with password protection

### 4.6 OCR Tests
- [ ] OCR runs on page image
- [ ] Text layer added invisibly to PDF
- [ ] Search works on OCR'd PDF
- [ ] Copy-paste works from OCR'd PDF
- [ ] English text OCR accurate (baseline)
- [ ] Bengali OCR (if model available; document limitation if not)

### 4.7 File Management Tests
- [ ] Recent document appears in Home recent list
- [ ] File starred; stars persist
- [ ] File removed from recent (clear menu)
- [ ] File duplicated; copy has suffix " Copy"
- [ ] File renamed via dialog
- [ ] File deleted; removed from list
- [ ] Folder added; new folder appears in file list
- [ ] Folder removed; contents gone from list

### 4.8 Export and Share Tests
- [ ] Export current page as PNG
- [ ] Export all pages to PDF folder
- [ ] Share PDF via system share sheet
- [ ] Convert image to PDF (from gallery)
- [ ] Print PDF via system printer
- [ ] Open with another app (system intent)

## 5. Test Metrics and Reporting

### 5.1 Test Coverage Targets
| Layer | Target | Current (PdfCraft Desktop) |
|---|---|---|
| Rust unit tests | ≥80% | 175 tests, 9 suites |
| Rust integration tests | ≥50% of crates | See workspace test binaries |
| Android unit tests | ≥30% of ViewModel logic | To be measured after implementation |
| UI widget tests | Critical paths only | To be developed |
| Functional feature tests | 100% of FEATURE_PARITY_MATRIX | In progress |

### 5.2 Test Result Recording
All test results recorded in `docs/mobile-integration/EXECUTION_LOG.md` with:
- Test name and description
- Pass/fail status
- Command used to run test
- Device/emulator info (if applicable)
- Timestamp
- Notes on failures or workarounds

### 5.3 Regression Test Suites
- **Full regression**: `cargo test --locked --workspace` + `./gradlew testDebugUnitTest` + UI smoke tests
- **Feature-specific**: Tests targeting one feature area at a time (e.g., only editing tests)
- **Build regression**: `./gradlew assembleDebug` + `cargo check --locked` as pre-commit hook

## 6. Device Test Plan

### 6.1 Available Devices
- **Primary**: ARM64 Android device (recommended: API 33+, ARM64)
- **Fallback**: x86_64 emulator (API 33+, x86_64 ABI)
- **Minimum**: API 29 (minSdk) on any ABI

### 6.2 Test Scenarios per Device
| Scenario | ARM64 Device | x86_64 Emulator |
|---|---|---|
| PDF open and render | ✓ | ✓ |
| Gesture navigation (scroll, pinch zoom) | ✓ | ✓ (mouse/keyboard equivalents) |
| Text search and selection | ✓ | ✓ (via ADB or emulator tools) |
| Save and reopen | ✓ | ✓ |
| Editing operations | ✓ | ✓ (may be slower with mouse) |
| Annotation tools | ✓ | ✓ (touch or stylus) |
| OCR execution | ✓ | ✓ (slower on emulator) |
| Save a copy | ✓ | ✓ |
| Share and print | ✓ | ✓ (emulator printer may not be physical) |
| Bengali text rendering | ✓ (if font added) | ✓ (if font added) |

### 6.3 Emulator Setup
1. AVD created with ARM64 system image (Google APIs)
2. Android SDK Platform 33+ installed
3. Play Store not required (app sideloaded via Gradle)
4. Storage permissions granted via adb: `adb shell pm grant io.github.puthiflow.pdfcraft android.permission.WRITE_EXTERNAL_STORAGE`
5. Network disabled during offline tests

## 7. Bug Prevention and Recovery

### 7.1 Pre-Commit Checks
```bash
# Rust
cargo fmt -- --check
cargo clippy -- -D warnings  (or allowlisted warnings)

# Kotlin
./gradlew lintDebug

# Build
./gradlew assembleDebug  (debug build must succeed)
```

### 7.2 Rollback Strategy
- Git feature branch per change area; merge to main only after acceptance
- Tag released versions: `v0.1.0`, `v0.2.0`, etc.
- Keep previous APK available if new build has critical bug
- Execution log documents what was tested and passed at each checkpoint

### 7.3 Failure Response
1. Diagnose root cause (test output, stack trace, logs)
2. Fix in source; add targeted test if bug was invisible
3. Rerun relevant tests and regression suite
4. Record result in execution log
5. If blocker: stop and report; do not merge until resolved

## 8. Test Environment Setup Checklist

### 8.1 Rust Toolchain
- [ ] `rustup target add aarch64-unknown-linux-android armv7-linux-androideabi i686-unknown-linux-android x86_64-unknown-linux-android`
- [ ] `cargo install cargo-ndk` (if not already)
- [ ] `rustup default 1.95+` (workspace requires rust-1.95)
- [ ] Cargo lock current (`cargo generate-lockfile` if changed)

### 8.2 Android SDK/NDK
- [ ] `ANDROID_HOME` set to SDK root
- [ ] `ANDROID_NDK_HOME` set to NDK root (version 29+)
- [ ] `cdk` (cargo-ndk) accessible via PATH
- [ ] SDK Platform 33+ and API 29 (minSdk) installed
- [ ] Build tools version compatible with Gradle plugin

### 8.3 Emulator or Device
- [ ] AVD created or device connected via USB
- [ ] USB debugging enabled on device (if using hardware)
- [ ] `adb devices` returns expected device/emulator
- [ ] `adb shell` accessible for permission grants

### 8.4 Project Configuration
- [ ] `build.gradle.kts` namespace updated to `io.github.puthiflow.pdfcraft`
- [ ] `AndroidManifest.xml` applicationId updated
- [ ] `strings.xml` has all PuthiFlow strings
- [ ] `Theme.kt` pdfColors updated to PuthiFlow palette
- [ ] Branding assets (icon, colors) in place

### 8.5 Test Data
- [ ] Sample PDFs from PdfCraft test corpus (in `test-artifacts/` or similar)
- [ ] Bengali PDF samples (for compatibility testing)
- [ ] Image files for image insertion/OCR tests
- [ ] Empty state test PDFs (no-document scenarios)

## 9. Execution Log

All testing activity documented in `docs/mobile-integration/EXECUTION_LOG.md`. This living document captures:
- Phase and timestamp
- Tests run and results
- Build status (debug/release)
- Known failures and blockers
- Next test actions
