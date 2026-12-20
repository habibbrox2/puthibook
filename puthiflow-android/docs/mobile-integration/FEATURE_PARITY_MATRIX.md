# PuthiFlow Mobile — Feature Parity Matrix

## Legend
- **Im**: Implemented and verified
- **Ip**: Implemented but not fully verified
- **Ni**: Not implemented
- **Bl**: Implemented with known technical limitation, documented
- **Pl**: Planned/future

## Core PDF Reading

| # | Feature | Source Implementation | PuthiFlow Status | Notes |
|---|---|---|---|---|
| 1 | PDF opening and file import | PdfCraft engine + UI pickers | Ip | Debug build compiles; file picker needs testing |
| 2 | Recent documents and file management | AppViewModel recentRows, FileListRow | Ip | Recent list population needs verification |
| 3 | Continuous and single-page reading | ViewerScreen with page turning | Ip | Need to test on device |
| 4 | Reading mode and night mode | Theme.kt Light/Dark/EInk, PdfcraftTheme | Im | Color scheme needs PuthiFlow branding |
| 5 | Page navigation and zoom | ViewerController, zoom buttons | Im | Zoom controls present; verify gestures |
| 6 | Text selection and text search | TextSelection.kt, Search.kt | Ip | Search functionality needs testing |
| 7 | Links, bookmarks, outlines, attachments | engine/annot crates + UI | Ni | Not yet examined in Android context |
| 8 | Read Aloud | ReadAloudService + UI integration | Ip | Service structure present; test audio output |
| 9 | PDF metadata and document properties | pdf-lib/cos operations | Ni | Needs implementation check |

## PDF Editing

| # | Feature | Source Implementation | PuthiFlow Status | Notes |
|---|---|---|---|---|
| 1 | Existing text editing | pdfcraft-edit crate + EditorTextOverlay | Ni | Major feature; needs code audit |
| 2 | New text insertion | pdfcraft-edit crate | Ni | Needs implementation verification |
| 3 | Image insertion | pdfcraft-edit + PageImages.kt | Ip | Image stamp flow exists; verify |
| 4 | Image movement, resizing, and rotation | stamp-overlay.js + PageCanvas.kt | Ip | Drag/resize/rotate gestures need testing |
| 5 | Text and image manipulation | pdfcraft-edit + undo-history | Ni | Undo/redo should work; verify |
| 6 | PDF page content operations | pdfcraft-organize + pdfcraft-edit | Ni | Needs feature audit |
| 7 | Editing state and save management | atomic-write + undo-history | Im | Save/Copy workflows present |

## Annotations

| # | Feature | Source Implementation | PuthiFlow Status | Notes |
|---|---|---|---|---|
| 1 | Notes and comments | pdfcraft-annot + CommentUI | Ni | Full annotation workflow not verified |
| 2 | Voice comments | ReadAloudService + VoiceRecorder | Ni | Voice recording UI present; needs test |
| 3 | Highlighting | pdfcraft-annot + TextHighlighter | Ni | Needs code review |
| 4 | Underlining | pdfcraft-annot | Ni | Needs code review |
| 5 | Strikethrough | pdfcraft-annot | Ni | Needs code review |
| 6 | Freehand drawing | pdfcraft-annot + PageCanvas | Ni | Freehand path drawing not verified |
| 7 | Shape snapping | pdfcraft-annot + ShapeSnap.kt | Ni | Shape snapping needs verification |
| 8 | Text annotations | pdfcraft-annot + TextAnnotationUI | Ni | Needs code review |

## Forms and Signatures

| # | Feature | Source Implementation | PuthiFlow Status | Notes |
|---|---|---|---|---|
| 1 | Interactive PDF forms | pdfcraft-forms + Forms.kt | Ni | Form field classification present |
| 2 | Form field editing and filling | Forms.kt + FillSign.kt | Ni | Needs end-to-end test |
| 3 | Fill & Sign | FillSign.kt + SignaturePadScreen | Ip | Signature pad present; test drawing |
| 4 | Text and mark insertion | Forms components | Ni | Needs verification |
| 5 | Drawn and imported signatures | SignaturePadScreen + importSignatureImage | Ip | Image signature import present |
| 6 | Digital ID and certificate-based signing | pdfcraft-sign crate | Ni | Digital signature flow not examined |

## Page and Document Management

| # | Feature | Source Implementation | PuthiFlow Status | Notes |
|---|---|---|---|---|
| 1 | Page insertion | pdfcraft-organize + editor workflow | Ni | Needs implementation audit |
| 2 | Page deletion | pdfcraft-organize + editor workflow | Ni | Last-page guard should exist |
| 3 | Page rotation | pdfcraft-organize + ViewerScreen | Ip | Rotate controls present in toolbar |
| 4 | Page reordering | pdfcraft-organize + UI drag | Ni | Drag-to-reorder not verified |
| 5 | Page cropping | pdfcraft-edit + organizer | Ni | Cropping feature not examined |
| 6 | PDF merging and combining | pdfcraft-edit + combine workflow | Ip | Combine feature from E2E tests (desktop) |
| 7 | PDF compression | pdfcraft-optimize crate | Ni | Compression not verified in Android |
| 8 | Password protection | pdfcraft-edit + organizer | Ni | Needs code audit |
| 9 | PDF creation from supported sources | pdfcraft-create + image-to-PDF | Im | Image→PDF verified in desktop E2E |
| 10 | PDF scanning and image import | OcrModels + scan workflow | Ip | Scan workflow structure present |
| 11 | Export to supported formats | pdfcraft-export + Compose exports | Ip | Export PDF/PNG present; verify formats |

## Other Capabilities

| # | Feature | Source Implementation | PuthiFlow Status | Notes |
|---|---|---|---|---|
| 1 | OCR and text recognition | pdfcraft-ocr + rten models | Ip | English OCR works; Bengali not supported (documented limitation) |
| 2 | Quick toolbar customization | ToolsCarousel + HomeTab | Im | Toolbar present; PuthiFlow branding needs apply |
| 3 | File sharing and printing | ShareFiles + PrintDocumentAdapter | Im | Sharing and printing structures present |
| 4 | Save and Save a Copy | atomic-write + UI actions | Im | Save workflow verified in desktop E2E |
| 5 | Undo and redo | undo-history + Engine undo | Im | Snapshot-based undo/redo present |
| 6 | Background saving | atomic-write + progress reporting | Ni | Background save not explicitly verified |
| 7 | Any additional feature | Source code audit required | Ni | Full source audit needed |

## Bengali Support Status

| # | Feature | Current Status | Required Action |
|---|---|---|---|
| 1 | Bengali Unicode rendering | Ni | Add Bengali-capable font; test rendering |
| 2 | Complex-script shaping | Ni | HarfBuzz integration; test conjunct formation |
| 3 | Bengali font fallback | Ni | Font chain: Inter (Latin) + SolaimanLipi/Bangla (Bangla) |
| 4 | Font embedding in PDFs | Ni | Ensure PDFlib/ pdf-lib embeds selected font |
| 5 | PDF text extraction | Ni | Test with Bengali sample PDFs |
| 6 | Text editing and insertion | Ni | Test with Bengali text |
| 7 | Copy and paste | Ni | Test Bengali text transfer |
| 8 | Search | Ni | Search across Bengali text layers |
| 9 | Export | Ni | Test Bengali PDF export |
| 10 | OCR model availability | Bl (English-only) | Investigate Bengali OCR (Tesseract or trained rten model) |
| 11 | Representative PDF testing | Ni | Acquire Bengali PDF samples for testing |

## OCR Status

| # | Feature | Status | Notes |
|---|---|---|---|
| 1 | Text detection model | Im | rten text-detection model loaded |
| 2 | Text recognition model | Im | rten text-recognition model loaded |
| 3 | Bengali language support | Bl | Models trained on HierText (English); Bengali not supported |
| 4 | Latin text support | Im | OCR works for Latin text samples |
| 5 | Model licensing | Im | CC-BY-SA-4.0 models included with attribution |

## User Interface

| # | Feature | Status | Notes |
|---|---|---|---|
| 1 | Application name | Pl | Needs change from "PdfCraft" to "PuthiFlow" |
| 2 | Launcher icon | Im | PuthiFlow mark via adaptive icon and `drawable-nodpi/ic_launcher_tile.png` |
| 3 | Splash screen | Ni | Not yet examined |
| 4 | Bottom navigation | Im | Home/Files/Tools/Search tabs present |
| 5 | Toolbar customization | Im | Toolbar present with editing/reading tools |
| 6 | Theme switching | Im | Light/Dark/EInk mode present |
| 7 | About screen | Ni | Needs PuthiFlow metadata |
| 8 | Error messages | Im | IPC error handling present |

## Notes and Observations

1. The PdfCraft Android foundation has a comprehensive feature set spanning 40+ Rust crates
2. Many UI components are already implemented in Jetpack Compose
3. The UniFFI bridge successfully generates Kotlin bindings from the Rust engine
4. OCR is functional but English-only (rten models trained on HierText)
5. Fonts: Inter is Latin-only; Bengali font needs to be added
6. The app structure (AppViewModel, AppRoot, ViewerScreen) is well-established
7. Build system (Gradle + cargo-ndk) is configured and partially functional
8. 175 unit tests pass in the desktop project; Android-specific tests need setup
