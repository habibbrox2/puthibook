# ADR: Bengali OCR language packs and Bijoy compatibility helpers

- Date: 2026-12-25
- Status: accepted (Phase 3; implements Phase 2 decisions D5 and D6)

## Context

PuthiBook's Electron Windows app read scanned Bengali pages with locally bundled
`assets/ocr/ben.traineddata.gz` and `eng.traineddata.gz` (tesseract.js 7,
`OEM.LSTM_ONLY`), added an invisible Bengali Unicode text layer, and classified
installed Bangla fonts into separate Bijoy (legacy) and Unicode fallback stacks.
The native Rust foundation ported PdfCraft 0.23.1, whose `ocr` crate only offers
`ocrs` (Latin-only) and an external Tesseract CLI with an allow-list that did not
include Bengali, and whose font layer has no Bijoy classification or fallback
stack.

Phase 2 D5 requires a PuthiBook recognizer/add-on with bundled `ben`/`eng` data,
Bangla OCR fixtures and license attribution. D6 requires a PuthiBook-owned Bijoy
font classification/fallback extension with a Bijoy/Unicode regression suite.

## Decision

1. Add the PuthiBook-owned `crates/puthibook-bangla` crate (workspace member via
   `crates/*`), keeping upstream `pdfcraft-*` package names unchanged.

2. **D5 — Bengali OCR**
   - The crate embeds `assets/ocr/ben.traineddata.gz` and
     `assets/ocr/eng.traineddata.gz` with `include_bytes!`, records their
     compressed/decompressed SHA-256 and sizes, verifies both digests, and stages
     decompressed `ben.traineddata` + `eng.traineddata` plus `configs/tsv` into a
     private temporary tessdata directory (`tempfile::TempDir`, removed on drop).
   - `crates/ocr` allow-lists Bengali as settings code `bn` → Tesseract pack
     `ben`, and accepts legacy `ben`/`eng` aliases. A mixed set `bn+en` maps to
     `ben+eng`.
   - `TesseractCli` gains `--tessdata-dir` support (`with_tessdata_dir`,
     `at_with_tessdata`, `find_with_tessdata`) and preserves existing upstream
     behaviour for languages outside the bundled packs.
   - `puthibook_bangla::BanglaOcr` implements `pdfcraft_ocr::Recognizer` for the
     installed Tesseract program with two clients: a bundled-tessdata client used
     when every requested pack is staged (`ben`/`eng`), and the program's normal
     tessdata client for other languages. The engine's Tesseract probe
     (`tesseract_engine`) constructs `BanglaOcr`, so Bengali/English packs work
     without an extra add-on install; the default `ocrs` engine stays unchanged.
   - The UI dialog and draft preferences offer Tesseract's allow-listed languages,
     including **Bengali** (`bn`) and **Bengali + English** (`bn+en`), while
     `ocrs`/Automatic remain English-only. The searchable-layer writer is
     unchanged and verified to round-trip Bengali Unicode through `/ToUnicode`
     without display fonts.
   - Bundled data provenance is recorded in `ATTRIBUTION.toml`,
     `ATTRIBUTION.md`, `NOTICE` and `LICENSES.toml` (Apache-2.0; Noto Sans Bengali
     font OFL-1.1).

3. **D6 — Bangla and Bijoy font compatibility**
   - `puthibook_bangla::bijoy` implements the Electron `classifyFontFamily`,
     `dedupeFonts` and `fontFamilyFor` rules as pure Rust: Bijoy matching
     (`Sutonny*`, `TonnyBangla`, `Bijoy`, `Boron`, `Anonno`, names ending `MJ`),
     Unicode Bengali matching (`Nirmala UI`, `Vrinda`, Noto Sans Bengali,
     Kalpurush, SolaimanLipi, Siyam Rupali, Hind Siliguri, Baloo Da, Noyon,
     Shanto, …), case-insensitive family de-duplication, CSS quoting, and
     separate fallback stacks. Bijoy fonts fall back only to Bijoy/generic UI
     faces; Unicode Bangla fonts fall back only to Unicode Bangla/generic UI faces.
   - The bundled `assets/fonts/NotoSansBengali-Regular.ttf` is exposed by
     `pdfcraft-fonts` as the always-present Bengali document/interface face
     (`document_bengali_font`, `ui_bengali_fonts`) and is added to the UI font
     fallback chains behind Inter. The Add-text path gains
     `ShapedScript::Bengali`/`shape_bengali`, using HarfBuzz with Noto Sans
     Bengali for conjuncts and pre-base vowel signs while keeping the logical
     Unicode text for editing/search; danda/double-danda and ZWJ/ZWNJ glue stay
     in their Bengali shaping run; `format_text_ui` shows separate
     **Bangla Unicode** and **Bangla Bijoy (Legacy)** groups from the installed
     font scan's `FontFile.bijoy`/`.bengali` classification. Bijoy names win
     classification when a name contains a Unicode hint (`TonnyBanglaMJ`).
     Visible **Editable text** OCR output for Bengali is refused with a clear
     message instead of writing `?` glyphs; Searchable Image (Exact) and Add text
     are the supported Bengali paths.
   - `crates/fonts/src/pdf.rs::legacy_indic_font` now also recognises legacy Bijoy
     family names alongside the existing Devanagari legacy Indic names, so
     `visual_order` handling applies to those documents without treating Unicode
     Bangla faces (`Nirmala UI`, `Noto Sans Bengali`, `Kalpurush`) as legacy.
   - Bengali conjunct/pre-base-vowel visual/logical ordering is covered by
     `crates/edit/src/indic.rs` regression tests.

4. Test fixtures and the live-OCR validation procedure are documented in
   `docs/testing/PHASE3_BENGALI_BIJOY_FIXTURES.md`. Live Tesseract recognition ran
   locally on 2026-12-25 with Tesseract 5.4.0.20240606 and passed through both
   the direct `BanglaOcr` test and the engine fixture test; the tests still skip
   when `tesseract` is absent. Unit tests prove staged data, allow-listing,
   language choices and searchable-layer Unicode fidelity without Tesseract.

## Alternatives

- Bundle a native Tesseract library via `leptess`/FFI: rejected for this phase;
  it adds a C/C++ build and redistributable binary dependency beyond the existing
  external CLI contract. `BanglaOcr` uses the same installed Tesseract contract
  as upstream while making the bundled language data available.
- Keep OCR data as external add-on folders only: rejected; PuthiBook requires
  offline Bengali OCR out of the box, while an external add-on folder requires
  manual installation. The upstream add-on contract remains available for `ocrs`
  models.
- Reuse `ocrs` for Bengali by training new ONNX models: not feasible in this
  change; existing `ocrs` models are Latin-only and remain the default for Latin.
- Put Bijoy helpers only in `pdfcraft-fonts`: rejected as the owning home because
  `puthibook-bangla` already depends on `pdfcraft-ocr` → `pdfcraft-fonts`; adding
  a reverse dependency would cycle. The small legacy-name detector is added to
  `pdfcraft-fonts`, while the fuller classification/fallback API lives in the
  PuthiBook crate.
- Substitute Unicode Bangla fonts into Bijoy fallbacks: rejected; it corrupts
  legacy Bijoy text as documented in the Electron implementation.

## Consequences and rollback

- The native binary embeds roughly 5 MB of compressed OCR language data; staging
  writes about 5 MB per Tesseract session to a temporary folder that is deleted on
  drop. The Tesseract probe only stages when a usable Tesseract program is found.
- Languages other than the bundled `ben`/`eng` use the program's installed
  tessdata as before; a mixed set containing a non-bundled pack (e.g. `bn+de`)
  must use the installed tessdata, so Bengali may be unavailable there.
- Bundled OCR recognition still requires an installed Tesseract program, matching
  the upstream external-CLI architecture; live Bengali recognition with installed
  Tesseract 5.4.0.20240606 passed locally on 2026-12-25 (the tests skip where
  Tesseract is absent).
- The bundled OCR recognizer degrades to the program's own tessdata (disabling
  only the staged Bengali/English routing) if staging or the bundled
  `--list-langs` probe fails, so a working system Tesseract is not disabled by
  a bundled-data problem.
- Editable-text (visible) OCR output for Bengali is refused until shaped visible
  output is implemented; Searchable Image (Exact) preserves Bengali Unicode and
  Add text shapes/renders Bengali. Existing-paragraph Bengali rewrite now falls
  back to the bundled Noto Sans Bengali outlines (Type 3 `PCBengali` fonts,
  shaped clusters and `/ActualText`) when no complete source program can shape
  the span, including glyphless OCR layers.
- `puthibook_bangla::bijoy_convert` is a pure-Rust port of the MIT-licensed
  KovaPDF `bijoy-unicode` engine (`bijoy_to_unicode`, `unicode_to_bijoy`,
  `keep_english`, precomposed/nukta and visarga-colon options, modern/classic
  flavours, report output, PDF byte decoding, Bijoy font-name detection),
  verified against the reference vectors.
- Non-embedded legacy Bijoy PDF fonts render and extract Unicode: on-screen
  viewer renders try the configured Bijoy/Bangla fallback family stack first
  (the Electron-parity `fallback_fonts`/`script_fonts` lists, skipping generic
  Latin faces), then the bundled Noto Sans Bengali face after Bijoy -> Unicode
  conversion and HarfBuzz shaping; exports/printing/OCR use the bundled face
  (never installing an unlicensed font into output). The native font picker
  orders its Bangla groups by the same stacks. This uses a PuthiBook patch to
  vendored `hayro-interpret` (`complex_text_shaper` hook and shaped glyphs).
- Bijoy <-> Unicode conversion API and non-embedded simple-font legacy Bijoy
  rendering hooks are complete for this scope; non-embedded Type0/CID legacy
  Bijoy PDFs or fonts with non-Bijoy encodings remain subject to hayro's normal
  fallback, and the legacy Bijoy PDF fixture stays deferred. The bundled Noto
  face (SIL OFL 1.1) and open-license font embedding policy are unchanged;
  proprietary Bijoy system fonts are read only by the on-screen viewer when
  already installed and are never embedded.
- Rollback: remove `crates/puthibook-bangla`, revert the engine/UI/ocr/fonts
  wiring and attribution entries. The original `assets/ocr/*.gz` and
  `assets/fonts/NotoSansBengali-Regular.ttf` remain untouched in the tree.

## Evidence

- `crates/puthibook-bangla/` (`Cargo.toml`, `src/lib.rs`, `src/ocr.rs`,
  `src/bijoy.rs`, `src/bijoy_convert.rs`, `src/bijoy_tables.rs`, `tests/ocr.rs`,
  `tests/bijoy.rs`, `tests/bijoy_convert.rs`, `tests/support/bijoy_convert_vectors.rs`)
- `crates/render/src/bangla.rs`, `crates/render/src/raster.rs`,
  `crates/render/Cargo.toml`, `vendor/hayro-interpret/**` (complex-text shaping
  hook), `vendor/README.md`
- `licenses/KovaPDF-bijoy-unicode-MIT.txt` (KovaPDF MIT attribution)
- `crates/ocr/src/tesseract.rs` Bengali allow-list, aliases, tessdata-dir support
- `crates/engine/src/ocr.rs`, `crates/engine/src/ocr/engines.rs` recognizer wiring
  and language choices
- `crates/ui-egui/src/workflows/ocr_ui.rs` language picker/draft preference tests
- `crates/fonts/src/{craft.rs,lib.rs,shaping.rs,shaped_text.rs}`,
  `crates/fonts/src/pdf.rs`, `crates/fonts/src/pdf/tests.rs`
- `crates/edit/src/{indic.rs,added.rs,added/layout.rs,added/draw.rs,text/fallback.rs,text_regions/styled.rs,tests.rs}`
- `crates/engine/src/{ocr.rs,ocr/engines.rs,text_fonts.rs}`
- `crates/ui-egui/src/{fonts.rs,workflows/ocr_ui.rs,panels/format_text_ui.rs,workflows/files.rs}`
- `crates/automation/src/a11y/ocr.rs` (`tesseract_languages` in `ocr_status`)
- `docs/testing/PHASE3_BENGALI_BIJOY_FIXTURES.md`, `ATTRIBUTION.toml`,
  `ATTRIBUTION.md`, `NOTICE`, `LICENSES.toml`
- Validation results recorded in `docs/development-log.md` (2026-12-25 D5/D6 entry).
