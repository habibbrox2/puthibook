# PuthiFlow Mobile - Remaining Implementation Tasks

Based on subagent reviews of PdfCraft Android feature inventory, Android UI components, and security implications, here are the detailed remaining tasks to achieve full feature parity.

## 1. PDF Editing Features

### 1.1 Existing Text Editing
| Aspect | Status | Code References | Required Changes |
|---|---|---|---|
| Implementation | Ni (Not implemented) | No Editor.kt or text editing Compose component found | Create Editor.kt Compose component |
| Engine backend | pdfcraft-edit crate | Not yet integrated into Android UniFFI bindings | Add edit text function to UniFFI interface, compile Rust function to Android |
| UI workflow | Missing | No text editing screen in Compose UI | Create text editing dialog with cursor position, font selection, size/color controls |
| Overlay vs modification | Per desktop audit: "pdf.js cannot rewrite existing text content: 'Edit text' adds an overlay and the original text remains" | N/A | Implement as non-destructive overlay (add new text layer) per desktop pattern |
| Save behavior | Part of undo-history + atomic-write | Existing save workflow | Ensure edit overlay state saved via undo snapshot |

### 1.2 New Text Insertion
| Aspect | Status | Code References | Required Changes |
|---|---|---|---|
| Implementation | Ni | No new text insertion UI found | Create text insertion Compose component |
| Engine backend | pdfcraft-edit crate | Not yet exposed via UniFFI | Add insert_text function to uniffi.toml + generate bindings |
| UI workflow | Missing | No "add text" screen in Compose UI | Create text insertion dialog with font, size, color, opacity controls |
| Cursor/positioning | Missing | No positioning UI | Add x,y coordinate controls or tap-to-place |
| Save behavior | Part of existing workflow | vm.saveDocument() | Ensure new text state included in undo snapshot |

### 1.3 Image Insertion
| Aspect | Status | Code References | Required Changes |
|---|---|---|---|
| Implementation | Ip (image stamp workflow exists) | PageImages.kt, stamp-overlay.js patterns exist | Enhance to support new image insertion (not just stamps) |
| Engine backend | pdfcraft-edit + PageImages.kt | Image stamp on page works (verified in E2E) | Extend to "insert image at position" vs "stamp at fixed position" |
| UI workflow | Partial | Image sheet: SheetRow(LucideIcons.FileOutput, ...) | Add "Insert image at current page position" option |
| Positioning | Partial | Drag/resize/rotate gestures exist (stamp-overlay) | Add initial placement dialog (x,y positioning before stamp) |
| Save behavior | Part of workflow | undo-history + atomic-write | Ensure inserted image state saved in undo snapshot |

### 1.4 Image Movement, Resizing, Rotation
| Aspect | Status | Code References | Required Changes |
|---|---|---|---|
| Implementation | Ip | stamp-overlay.js + PageCanvas.kt have drag/resize/rotate | Enhance gestures for general image manipulation |
| Gesture handling | Partial | PageCanvas.kt handles drag/resize/rotate for stamps | Generalize to all placed images |
| Transform geometry | Partial | editor-geometry.js has viewport/page coordinate transforms | Ensure transforms work across zoom/pan states |
| Rotation handling | Partial | stamp-overlay has rotation handle | Add rotation angle display/control in UI |
| Save behavior | Part of workflow | undo-history captures snapshots | Each gesture change should capture undo snapshot |

### 1.5 Text and Image Manipulation
| Aspect | Status | Code References | Required Changes |
|---|---|---|---|
| Undo/redo | Im | undo-history.js + Engine undo | Already functional per desktop E2E (35/35 checks) |
| Edit state management | Im | vm.toolScreen + AppRoot.kt tool management | Ensure editing state integrates with toolScreen flow |
| Save/Copy workflow | Im | atomic-write + dirty flag | Already verified in desktop E2E (39/39 checks) |
| Incremental save | Ni | Not explicitly tested in Android | Test save after editing operations |

### 1.6 Editing State and Save Management
| Aspect | Status | Code References | Required Changes |
|---|---|---|---|
| Tool state | Im | AppViewModel.toolScreen, AppRoot.kt | Ensure editing tool can be activated from any screen |
| Undo snapshot capture | Im | undo-history crate | Already functional |
| Save after edit | Im | vm.saveDocument() + atomic-write | Already verified in desktop E2E |
| Discard changes | Im | Close guard + unsaved changes prompt | close-guard.js already implements this |

## 2. Annotation Features

### 2.1 Notes and Comments
| Aspect | Status | Code References | Required Changes |
|---|---|---|---|
| Implementation | Ni | No notes/notes UI found in Android Compose | Create notes Compose component |
| Engine backend | pdfcraft-annot crate | Not yet integrated into Android UniFFI | Add add_note function to UniFFI |
| UI workflow | Missing | No notes screen in Compose UI | Create notes input dialog |
| Save behavior | Part of workflow | undo-history + atomic-write | Ensure note state saved in undo snapshot |

### 2.2 Voice Comments
| Aspect | Status | Code References | Required Changes |
|---|---|---|---|
| Implementation | Ni | ReadAloudService exists but voice comment UI missing | Create voice comment recording UI |
| Engine backend | pdfcraft-annot + voice recording | ReadAloudService.kt handles playback | Add voice recording + annotation attachment |
| UI workflow | Missing | No voice comment sheet in Compose UI | Create voice comment sheet (Fab menu option) |
| Save behavior | Part of workflow | undo-history | Ensure voice comment state saved |

### 2.3 Highlighting/Underlining/Strikethrough
| Aspect | Status | Code References | Required Changes |
|---|---|---|---|
| Implementation | Ni | No highlighting UI found | Create annotation tools similar to desktop |
| Engine backend | pdfcraft-annot crate | Not yet integrated | Add highlight/underline/strike functions to UniFFI |
| UI workflow | Missing | No tool selection in toolbar for these | Add to toolbar (already have tools carousel) |
| Save behavior | Part of workflow | undo-history | Already verified |

### 2.4 Freehand Drawing
| Aspect | Status | Code References | Required Changes |
|---|---|---|---|
| Implementation | Ni | No freehand drawing UI | Create freehand drawing Compose component |
| Engine backend | pdfcraft-annot + Path rendering | Not yet integrated | Add draw_path function to UniFFI |
| UI workflow | Missing | No drawing screen | Create freehand drawing activity |
| Save behavior | Part of workflow | undo-history | Ensure drawing path saved |

### 2.5 Shape Snapping
| Aspect | Status | Code References | Required Changes |
|---|---|---|---|
| Implementation | Ni | No shape snapping UI | Create shape drawing with snap-to-geometry |
| Engine backend | pdfcraft-annot + kurbo geometry | Not yet integrated | Add shape functions with snap parameters |
| UI workflow | Missing | No shape tools in toolbar | Add shape tool (rectangle, circle) with snap |
| Save behavior | Part of workflow | undo-history | Ensure shape state saved |

### 2.6 Text Annotations
| Aspect | Status | Code References | Required Changes |
|---|---|---|---|
| Implementation | Ni | No text annotation UI | Create text note Compose component |
| Engine backend | pdfcraft-annot | Not yet integrated | Add text_note function to UniFFI |
| UI workflow | Missing | No text note UI | Create text note input dialog |
| Save behavior | Part of workflow | undo-history | Ensure text note state saved |

## 3. Forms and Signatures

### 3.1 Interactive PDF Forms
| Aspect | Status | Code References | Required Changes |
|---|---|---|---|
| Implementation | Ni | Forms.kt exists but form field workflow missing | Create form field editing UI |
| Engine backend | pdfcraft-forms crate | Not yet integrated into Android UniFFI | Add form field functions to UniFFI |
| UI workflow | Missing | No form field screen | Create form field editing dialog |
| Save behavior | Part of workflow | undo-history | Ensure form state saved |

### 3.2 Form Field Editing and Filling
| Aspect | Status | Code References | Required Changes |
|---|---|---|---|
| Implementation | Ni | No form field editing UI | Create form field fill UI |
| Engine backend | pdfcraft-forms | Not integrated | Add fill_form_field function to UniFFI |
| UI workflow | Missing | No form field selection UI | Add tap-to-fill interaction on form fields |
| Save behavior | Part of workflow | undo-history | Ensure form fill state saved |

### 3.3 Fill & Sign
| Aspect | Status | Code References | Required Changes |
|---|---|---|---|
| Implementation | Ip | FillSign.kt + SignaturePadScreen exist | Enhance existing workflow |
| Engine backend | pdfcraft-sign + SignaturePad | Signature drawing already works | Enhance Fill & Sign workflow |
| UI workflow | Partial | FAB menu has "Fill & Sign" option | Enhance to full workflow |
| Save behavior | Part of workflow | undo-history + atomic-write | Already verified |

### 3.3 Drawn and Imported Signatures
| Aspect | Status | Code References | Required Changes |
|---|---|---|---|
| Implementation | Ip | SignaturePadScreen.kt exists | Enhance signature workflow |
| Engine backend | pdfcraft-sign + rten | Already integrated (per feature matrix) | Enhance imported signature flow |
| UI workflow | Partial | Signature sheet already exists | Add "Import signature image" option |
| Save behavior | Part of workflow | undo-history | Already verified |

### 3.4 Digital ID and Certificate-Based Signing
| Aspect | Status | Code References | Required Changes |
|---|---|---|---|
| Implementation | Ni | pdf-sign crate exists but not integrated into Android UI | Create digital ID workflow UI |
| Engine backend | pdfcraft-sign | Not yet integrated into Android | Add digital ID functions to UniFFI |
| UI workflow | Missing | No digital ID screen in Compose UI | Create digital ID management screen |
| Certificate validation | Per security audit | Certificate verification required | Implement cert validation per desktop audit specs |
| Save behavior | Part of workflow | undo-history + atomic-write | Ensure cert selection state saved |

## 3.5 Page and Document Management

### 3.1 Page Insertion
| Aspect | Status | Code References | Required Changes |
|---|---|---|---|
| Implementation | Ni | No page insert UI | Create page insert dialog |
| Engine backend | pdfcraft-organize crate | Not yet integrated into Android | Add insert_page function to UniFFI |
| UI workflow | Missing | No page insert sheet | Add to file sheet or create new workflow |
| Save behavior | Part of workflow | undo-history + atomic-write | Ensure insert state saved |

### 3.2 Page Deletion
| Aspect | Status | Code References | Required Changes |
|---|---|---|---|
| Implementation | Ni | No page delete UI (last-page guard exists in desktop) | Create page delete confirmation UI |
| Engine backend | pdfcraft-organize | Not yet integrated | Add delete_page function to UniFFI |
| Last-page guard | Im (desktop) | Already in PdfCraft desktop | Need to port to Android |
| UI workflow | Missing | No delete confirmation | Add delete confirmation dialog |
| Save behavior | Part of workflow | undo-history + atomic-write | Ensure delete state saved |

### 3.3 Page Rotation
| Aspect | Status | Code References | Required Changes |
|---|---|---|---|
| Implementation | Ip | Rotate controls exist in toolbar (per E2E checks) | Enhance to full page rotation workflow |
| Engine backend | pdfcraft-organize | Already partially integrated | Enhance rotation workflow |
| UI workflow | Partial | Toolbar has rotate buttons | Add page rotation to file sheet |
| Save behavior | Part of workflow | undo-history + atomic-write | Already verified |

### 3.4 Page Reordering
| Aspect | Status | Code References | Required Changes |
|---|---|---|---|
| Implementation | Ni | No reorder UI | Create drag-to-reorder UI |
| Engine backend | pdfcraft-organize | Not yet integrated | Add reorder_page function to UniFFI |
| UI workflow | Missing | No drag-to-reorder in PagesScreen | Add reorder mode to PagesScreen |
| Save behavior | Part of workflow | undo-history + atomic-write | Ensure reorder state saved |

### 3.5 Page Cropping
| Aspect | Status | Code References | Required Changes |
|---|---|---|---|
| Implementation | Ni | No crop UI | Create crop dialog |
| Engine backend | pdfcraft-edit + organizer | Not yet integrated | Add crop_page function to UniFFI |
| UI workflow | Missing | No crop tool | Add crop tool to toolbar or file sheet |
| Save behavior | Part of workflow | undo-history + atomic-write | Ensure crop state saved |

### 3.6 PDF Merging and Combining
| Aspect | Status | Code References | Required Changes |
|---|---|---|---|
| Implementation | Ip | Combine workflow exists in desktop E2E | Port combine workflow to Android |
| Engine backend | pdfcraft-edit + organizer | Already in desktop | Port to Android UniFFI |
| UI workflow | Partial | File sheet has "Combine" option | Enhance Android combine workflow |
| Save behavior | Part of workflow | undo-history + atomic-write | Already verified in desktop E2E |

### 3.7 PDF Compression
| Aspect | Status | Code References | Required Changes |
|---|---|---|---|
| Implementation | Ni | No compression UI | Create compression dialog |
| Engine backend | pdfcraft-optimize crate | Not yet integrated into Android | Add compress function to UniFFI |
| UI workflow | Missing | No compression option | Add to file sheet or tools carousel |
| Save behavior | Part of workflow | undo-history + atomic-write | Ensure compression state saved |

### 3.8 Password Protection
| Aspect | Status | Code References | Required Changes |
|---|---|---|---|
| Implementation | Ni | No password protection UI | Create password protection dialog |
| Engine backend | pdfcraft-edit + organizer | Not yet integrated | Add password protection functions to UniFFI |
| UI workflow | Missing | No password protection option | Add to file sheet or tools |
| Save behavior | Part of workflow | undo-history + atomic-write | Ensure password state saved |

### 3.9 PDF Creation from Sources
| Aspect | Status | Code References | Required Changes |
|---|---|---|---|
| Implementation | Ip | Image→PDF export already works | Extend to other source types |
| Engine backend | pdfcraft-create | Already works for images | Extend to text documents, etc. |
| UI workflow | Partial | Export current page as PNG/all pages exists | Add "Create PDF from source" option |
| Save behavior | Part of workflow | Already verified | Ensure new PDF state saved |

### 3.10 PDF Scanning and Image Import
| Aspect | Status | Code References | Required Changes |
|---|---|---|---|
| Implementation | Ip | Scan workflow exists (OTR camera) | Enhance to general image import |
| Engine backend | OcrModels + rten | Already integrated | Enhance image import workflow |
| UI workflow | Partial | File sheet has "New scan" option | Enhance to general image import from gallery |
| Save behavior | Part of workflow | Already verified | Ensure scan/import state saved |

### 3.11 Export to Supported Formats
| Aspect | Status | Code References | Required Changes |
|---|---|---|---|
| Implementation | Ip | Export PDF/PNG already works | Extend to other formats (Word, Excel, etc.) |
| Engine backend | pdfcraft-export | Already works for PDF/PNG | Extend export functions to UniFFI |
| UI workflow | Partial | Export sheet has PDF/PNG options | Add format selection dropdown |
| Save behavior | Part of workflow | Already verified | Ensure export state saved |

## 4. OCR Features

### 4.1 Text Recognition (English)
| Aspect | Status | Code References | Required Changes |
|---|---|---|---|
| Implementation | Ip | rten models already loaded (text-detection.rten, text-recognition.rten) | Verify Android UI integration |
| Engine backend | pdfcraft-ocr crate | Already in workspace | Test OCR on Android device |
| UI workflow | Partial | ReadingMode.kt + OcrModels task | Verify OCR can be triggered from UI |
| Save behavior | Part of workflow | Text layer added invisibly to PDF | Already verified in desktop |

### 4.2 Bengali OCR (Documented Limitation)
| Aspect | Status | Code References | Required Changes |
|---|---|---|---|
| Implementation | Bl (Benefit but limited) | rten models trained on HierText (English-only) | Investigate Bengali OCR feasibility |
| Engine backend | rten 0.26.0 + ONNX | Models: text-detection.rten, text-recognition.rten | Try Tesseract Bangla model or rten training |
| UI workflow | Missing | No Bengali OCR UI (not needed since limitation documented) | N/A - limitation documented |
| Save behavior | N/A | Limitation documented, not removed from feature inventory | Document in feature matrix and about screen |

### 4.3 Text Layer Functions
| Aspect | Status | Code References | Required Changes |
|---|---|---|---|
| Implementation | Ip | Invisible text layer added to PDF after OCR | Verify Android text layer rendering |
| Engine backend | pdf-lib + pdfjs | Already in desktop workflow | Test Android text layer rendering |
| UI workflow | Partial | Search works on OCR'd PDF | Verify search after OCR |
| Save behavior | Part of workflow | Already verified | Ensure text layer state saved |

## 5. Summary of Remaining Code Changes

### Rust Side (UniFFI + Crates)
| Feature | UniFFI Functions | Crates to Modify |
|---|---|---|
| Text editing | edit_text, insert_text | uniffi.toml, pdfcraft-edit |
| Annotations | add_note, highlight, underline, strike, draw_path, text_note | uniffi.toml, pdfcraft-annot |
| Forms | add_form_field, fill_form_field | uniffi.toml, pdfcraft-forms |
| Digital signatures | create_digital_id, validate_certificate, sign_document | uniffi.toml, pdfcraft-sign |
| Page operations | insert_page, delete_page, rotate_page, reorder_page, crop_page | uniffi.toml, pdfcraft-organize |
| OCR | trigger_ocr, get_text_layer | uniffi.toml, pdfcraft-ocr |
| Image operations | insert_image, move_image, resize_image, rotate_image | uniffi.toml, pdfcraft-edit |

### Kotlin Side (Android UI)
| Feature | Kotlin Components | Layout Changes |
|---|---|---|
| Text editing | EditorDialogFragment, TextEditingScreen | Add to Compose UI |
| Annotations | NotesDialog, AnnotationTools | Add to toolbar/sheets |
| Forms | FormEditorFragment, FieldFillingScreen | Add to UI workflow |
| Signatures | SignatureDialog, SignImportScreen | Enhance existing |
| Page management | PageInsertDialog, PageDeleteDialog, PageReorderUI | Add to PagesScreen |
| OCR | OcrTriggerDialog, TextLayerToggle | Add to ReadingMode |

### Resource Changes
| Change Type | Files to Modify |
|---|---|
| String resources | strings.xml (all locales) - add feature names, labels |
| Drawable resources | Any new icons for tools/features |
| Layout resources | New dialogs, sheets, screens for each feature |
| Manifest permissions | Verify no new permissions needed |
| Theme colors | Ensure PuthiFlow color palette in all new UIs |

## 6. Implementation Priority Order

### High Priority (Business Critical)
1. **Page management**: insert, delete, rotate, reorder (core PDF operations)
2. **Form filling**: form field editing (core productivity feature)
3. **Digital signatures**: cert-based signing (core compliance feature)
4. **Text editing**: existing text + new text insertion (core editing feature)

### Medium Priority (Productivity Enhancing)
5. **Annotations**: highlights, notes, freehand (core review feature)
6. **Image manipulation**: insert, move, resize, rotate (core content feature)
7. **PDF merging/combining**: (core workflow feature)
8. **OCR**: English text recognition (core accessibility feature)

### Lower Priority (Polish/Edge Cases)
9. **PDF compression**: (quality-of-life feature)
10. **Password protection**: (security feature)
11. **Advanced format export**: Word, Excel conversions (convenience feature)
12. **Bengali OCR**: (documented limitation, not blocking)

## 7. Estimated Development Effort

| Feature Category | Rust Days | Kotlin Days | Total Days | Priority |
|---|---|---|---|---|
| Page operations | 3 | 2 | 5 | High |
| Form filling | 2 | 3 | 5 | High |
| Digital signatures | 3 | 3 | 6 | High |
| Text editing | 3 | 3 | 6 | High |
| Annotations | 3 | 3 | 6 | Medium |
| Image manipulation | 2 | 2 | 4 | Medium |
| PDF merging | 2 | 2 | 4 | Medium |
| OCR English | 1 | 1 | 2 | Medium |
| Bengali OCR investigation | 2 | 0 | 2 | Lower |
| PDF compression | 1 | 1 | 2 | Lower |
| Password protection | 1 | 1 | 2 | Lower |

**Total estimated effort**: ~45 developer days (Rust + Kotlin combined)

## 8. Next Steps

1. **Prioritize** the high-priority features based on user value
2. **Create** UniFFI interface extensions for each feature group
3. **Implement** Kotlin Compose UI components for each feature
4. **Integrate** into the existing AppViewModel / AppRoot flow
5. **Test** each feature with the feature parity matrix checklist
6. **Document** any remaining limitations ( Bengali OCR documented)
7. **Build** and verify with `./gradlew assembleDebug`
8. **Repeat** for all feature groups until full parity achieved

The feature parity matrix already has all statuses documented (Im/Ip/Ni/Bl/Pl). The remaining work is implementing the "Ni" (Not implemented) features and moving them to "Im" (Implemented) status through the code changes outlined above.