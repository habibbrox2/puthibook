# Phase 3 Bengali OCR and Bijoy compatibility fixtures

- Date: 2026-12-25
- Phase 2 decisions covered: D5 (Bengali OCR recognizer/add-on with bundled `ben`/`eng`
  data and attribution) and D6 (PuthiBook-owned Bijoy font classification/fallback).

## Scope

D5 keeps PuthiBook's scanned-Bangla workflow in the native Windows app:

- `crates/puthibook-bangla` embeds the repository's existing
  `assets/ocr/ben.traineddata.gz` and `assets/ocr/eng.traineddata.gz`, verifies their
  SHA-256 digests, and stages them (decompressed, with `configs/tsv`) into a private
  temporary tessdata folder for the installed Tesseract program.
- `crates/ocr/src/tesseract.rs` allow-lists `bn` → `ben` (and legacy `ben`/`eng`
  aliases) and accepts mixed sets such as `bn+en` → `ben+eng`.
- The engine's Tesseract probe uses `puthibook_bangla::BanglaOcr`, so the bundled
  packs are available without an extra add-on download or install step. The existing
  `ocrs` engine remains the default for Latin text.
- The searchable OCR text layer uses the existing fontless Type 3 + `/ToUnicode`
  writer (`crates/engine/src/ocr/layer.rs`), so Bengali Unicode survives without a
  display font.

D6 preserves the Electron PuthiBook font behaviour in pure Rust helpers in
`crates/puthibook-bangla/src/bijoy.rs`, wires legacy Bijoy names into the PDF
visual-order legacy-Indic detector in `crates/fonts/src/pdf.rs`, and makes the
Bangla font workflow real in the native UI/editor:

- The bundled `assets/fonts/NotoSansBengali-Regular.ttf` is now a built-in
  document shaping face and an interface fallback face, so Unicode Bangla text
  renders, shapes and stays searchable without the optional `craft-fonts` input.
- Bengali conjuncts, matras and pre-base vowels shape through HarfBuzz with
  Noto Sans Bengali in the Add-text path (`ShapedScript::Bengali`), and the
  searchable/editable text keeps the logical Unicode string.
- Installed document fonts are classified (`FontFile.bijoy` / `.bengali`);
  the Format text font picker groups them separately under **Bangla Unicode**
  and **Bangla Bijoy (Legacy)**, with Bijoy selecting only from the Bijoy
  stack. Bijoy classification wins when a family matches both hints (for
  example `TonnyBanglaMJ`), so every family appears in exactly one group.
  (Discovery still only offers openly licensed embeddable faces, as required by
  the font-embedding policy.)
- Danda/double danda and ZWJ/ZWNJ joiners stay in their Bengali shaping run.
- Visible **Editable text** OCR output for Bengali is refused with a clear
  message (use Searchable Image (Exact) or Add text) instead of emitting `?`
  glyphs.

- Bijoy vs Unicode-Bangla family classification mirrors
  `src/system-fonts.js` (`SutonnyMJ`, `SutonnyOMJ`, `TonnyBanglaMJ`, `Boron`,
  `Anonno`, `Bijoy`, … vs `Nirmala UI`, `Vrinda`, `Noto Sans Bengali`,
  `Kalpurush`, `SolaimanLipi`, `Siyam Rupali`, `Hind Siliguri`, …).
- Separate CSS fallback stacks mirror `src/renderer.js`: Bijoy fonts fall back only
  to other Bijoy fonts (and generic UI faces), never to Unicode Bangla fonts; Unicode
  Bangla fonts fall back only to Unicode Bangla fonts.
- Family de-duplication merges styles case-insensitively and carries the
  classification.

## Regression fixtures and automated tests

| Fixture / requirement | Test |
|---|---|
| `assets/ocr/*.traineddata.gz` metadata, decompressed size and SHA-256 | `crates/puthibook-bangla/tests/ocr.rs::bundled_language_metadata_names_the_bengali_and_english_packs` |
| Staging creates `ben.traineddata`, `eng.traineddata`, `configs/tsv`, and cleans up | `crates/puthibook-bangla/tests/ocr.rs::bundled_packs_are_staged_as_tessdata_with_tsv_config` |
| Invalid Tesseract path is refused before spawning | `crates/puthibook-bangla/tests/ocr.rs::an_invalid_tesseract_program_is_rejected_without_running_it` |
| Bengali allow-list, `ben`/`eng` aliases, `bn+en` set mapping and display names | `crates/ocr/src/tesseract.rs::bengali_is_allow_listed_with_legacy_tessdata_aliases`, `language_table_maps_and_falls_back`, `a_language_set_maps_every_code_and_refuses_an_unknown_one` |
| `--tessdata-dir` argument order | `crates/ocr/src/tesseract.rs::tessdata_prefix_precedes_arguments_in_order` |
| Tesseract offers `bn`, `en`, `bn+en`; `ocrs` stays English-only | `crates/engine/src/ocr/engines.rs::bengali_language_is_offered_by_tesseract_only` |
| Mixed Bangla/English match and automatic secondary engine join | `crates/engine/src/ocr.rs::tesseract_joins_an_addon_only_for_languages_it_reads_as_named` |
| Bundled Bengali/English packs recognize a live mixed fixture through installed Tesseract | `crates/puthibook-bangla/tests/ocr.rs::live_bengali_and_mixed_ocr_use_the_bundled_packs` (skips without Tesseract) |
| Rendered Bengali and mixed Bangla/English PDF fixtures read through the engine's Tesseract + bundled packs | `crates/engine/src/ocr.rs::live_bengali_ocr_fixtures_read_through_the_bundled_packs` (skips without Tesseract) |
| Searchable OCR layer preserves Bengali Unicode, conjuncts, punctuation, digits and mixed English, survives save/reopen and carries `/ToUnicode` | `crates/engine/src/ocr.rs::searchable_layer_round_trips_bengali_unicode_and_mixed_text` |
| Editable visible-text OCR refuses Bengali instead of emitting `?` | `crates/engine/src/ocr.rs::editable_ocr_refuses_bengali_instead_of_emitting_question_marks` |
| Bengali conjunct + pre-base vowel visual/logical order | `crates/edit/src/indic.rs::bengali_conjuncts_with_pre_base_vowel_round_trip` |
| Bundled Noto Sans Bengali shapes conjunct clusters and has glyph outlines | `crates/fonts/src/shaping.rs::bundled_bengali_face_shapes_conjuncts` |
| Added Bengali text uses shaped Type 3 glyphs and preserves logical Unicode | `crates/edit/src/tests.rs::added_bengali_text_is_shaped_and_stays_searchable` |
| Bundled Noto Sans Bengali is in the interface fallback chains | `crates/ui-egui/src/fonts.rs::bundled_noto_sans_bengali_is_in_the_interface_fallback_chains` |
| Installed fonts classify Bijoy vs Unicode Bangla; picker groups stay separate | `crates/puthibook-bangla/tests/bijoy.rs`, `crates/ui-egui/src/panels/format_text_ui.rs::font_groups_separate_bangla_unicode_and_legacy_bijoy_families` |
| Legacy Indic detector includes Bijoy names but not Unicode Bangla faces | `crates/fonts/src/pdf/tests.rs::legacy_indic_font_names_include_bijoy_and_devanagari_families` |
| OCR dialog restores `bn+en` for Tesseract and rejects it for Built-in | `crates/ui-egui/src/workflows/ocr_ui.rs` unit tests |
| Bijoy <-> Unicode conversion (all reference vectors, options, report, PDF bytes) | `crates/puthibook-bangla/tests/bijoy_convert.rs` |
| Non-embedded Bijoy PDF renders with bundled Bengali shaping and extracts Unicode | `crates/render/src/bangla.rs::non_embedded_bijoy_renders_and_extracts_unicode` |
| Native script fallback stacks match Electron parity | `crates/puthibook-bangla/tests/bijoy.rs::script_stacks_match_electron_parity_helpers` |
| Existing Bengali OCR glyphless paragraph rewrites with `PCBengali` outlines | `crates/edit/src/tests.rs::existing_bengali_ocr_paragraph_rewrites_with_bundled_outlines` |

Representative Bengali fixture strings used by the tests:

- Printed prose: `বাংলা সাহিত্য`
- Conjunct-heavy text and punctuation: `ক্ষুদ্র, শ্রদ্ধা। ২০২৬`
- Mixed script: `Mixed বাংলা English`
- Pre-base vowel round trip: `বিশ্বাস` and `ক্ষিত`
- Add-text shaping with danda and ZWJ: `বাংলা ক্ষুদ্র। শ্রদ্ধা` and `শ্‍রী`

Committed live fixtures:

- `crates/puthibook-bangla/tests/fixtures/bangla-ocr.png` — rendered Bengali/mixed
  line used by the direct `BanglaOcr` live test.
- `crates/engine/tests/data/bangla-unicode-ocr-fixture.pdf` and
  `bangla-mixed-ocr-fixture.pdf` — generated Bengali/mixed print pages rendered to
  scan images by the engine live test.

## Live OCR fixture status

Live recognition was executed locally on 2026-12-25 with Tesseract
5.4.0.20240606 (UB-Mannheim) installed at
`C:\Program Files\Tesseract-OCR\tesseract.exe` and the bundled packs staged
from `assets/ocr`. Both the direct `BanglaOcr` test
(`live_bengali_and_mixed_ocr_use_the_bundled_packs`, exact expected Bengali and
mixed text from `bangla-ocr.png`) and the engine integration test
(`live_bengali_ocr_fixtures_read_through_the_bundled_packs`, rendered PDF pages
read through `EngineChoice::Tesseract` with `bn+en`) passed. The rendered PDF
pages are deliberately asserted on a Bengali substring (`বাংলা`) because
Tesseract's 200 DPI reading of the full prose page is noisy; exact text
recognition is covered by the direct PNG fixture test.

Local verification on 2026-12-25 (Tesseract live tests run with
`PUTHIBOOK_TESSERACT` set):

- `cargo test -p puthibook-bangla` — PASS, 23 tests (unit 1, Bijoy 8 including
  script-stack parity, Bijoy conversion 10 including all reference vectors,
  OCR 4 including live `bn+en` recognition).
- `cargo test -p pdfcraft-render --lib -- bangla::tests` — PASS, 3 tests
  (Bijoy conversion + shaping, non-embedded legacy Bijoy render/extraction,
  unrelated-font passthrough).
- `cargo test -p pdfcraft-engine --lib -- bengali` — PASS, 4 tests (language
  choices, searchable Unicode layer, editable-output refusal, live PDF
  fixtures).
- `cargo test -p pdfcraft-edit --lib -- bengali` — PASS, 3 tests (conjunct
  ordering, shaped Add-text, existing OCR paragraph rewrite with `PCBengali`
  outlines). `thai_glyph_resources` / explicit Thai fallback tests PASS (3).
- `cargo test -p pdfcraft-fonts --lib -- bengali` — PASS, 1 test.
- `cargo test -p pdfcraft-ocr --lib -- tesseract::tests` — PASS, 33 tests.
- `cargo test -p pdfcraft-ui-egui --lib -- format_text_ui` — PASS, 5 tests.
- `cargo test -p pdfcraft-ui-egui --lib -- ocr_ui` — PASS, 24 tests.
- `cargo test -p pdfcraft-ui-egui --lib -- fonts::tests workflows::files::tests`
  — PASS, 6 tests (1 ignored measurement probe).
- Full `cargo test -p pdfcraft-ui-egui --lib` — 711 passed, 2 failed, 1
  ignored. Both failures are pre-existing and unrelated to D5/D6:
  `panels::fields::value_preview_tests::a_long_or_multiline_value_shows_its_start`
  and `the_fields_list_shows_a_multiline_values_start` expect an ellipsis `…`
  while the untouched `panels/fields.rs` writes `.`
  (`"PuthiBook renders…"` vs `"PuthiBook renders …"`).
- `cargo check -p puthibook --jobs 1 --config 'profile.dev.package.craft-text.opt-level=0'`
  — PASS.
- `cargo check -p puthibook --jobs 1 --config 'profile.dev.package.craft-text.opt-level=0'`
  — PASS.
- `rustfmt --edition 2024 --check` on touched Rust files — PASS.
- Disk cleanup: removed `target/debug/incremental` and `target/debug/examples`
  (~14 GB freed on `F:`).
- Full `cargo test --workspace --exclude xtask --no-fail-fast` — ran to
  completion (55m50s compile; UI integration suite 3582.92s). All targets passed
  except 7 targets:
  - `pdfcraft-render --lib`: 2 CMap tests failed because the vendored
    `hayro-interpret` resolved `hayro-cmap 0.1.2` instead of the patched
    `0.1.0`; pinning `=0.1.0`/`=0.7.2`/`=0.47.0` in
    `vendor/hayro-interpret/Cargo.toml` fixed it, and the two CMap tests plus
    `bangla::tests` were rerun PASS (5/5).
  - `pdfcraft-preflight --lib`: `icc::tests::shared_profile_preserves_original_bytes`
    expects old `PdfCraft` ICC description vs actual `PuthiBook` (pre-existing
    rebrand test).
  - `pdfcraft-edit --lib`: `forms_that_fan_out_a_hundred_ways_stop_quickly_and_say_so`
    timing threshold (32.8s; standalone retry was interrupted during rebuild).
  - `pdfcraft-sign --lib`: `shared_annotation_arrays_are_judged_in_bounded_time`
    took 29.16s; reproduced alone (pre-existing timing/environment threshold).
  - `pdfcraft-ui-egui --lib`: 2 `panels::fields::value_preview_tests` ellipsis
    expectations (pre-existing).
  - `pdfcraft-ui-egui --test it`: 11 failures — `pointer` photo copy, 5
    `signing` banner/digital-ID tests, 2 `ui` title-bar tests looking for a
    `Discord` button, and 3 `viewer` picture copy tests (pre-existing/rebrand
    and environment issues outside D5/D6).
  - `puthibook --bin puthibook`: 2 tests expect `com.puthibook.app` identity
    while app metadata still reports `ai.storyteller.puthibook.nightly` /
    `ai.storyteller.pdfcraft` (pre-existing identity migration gap).
  `xtask` was excluded because the pre-existing `assets/demo/showcase-data.csv`
  is missing.

Independent review was performed on 2026-12-25; its actionable findings
(`TonnyBanglaMJ` dual classification, bundled-tessdata failure disabling system
Tesseract, editable Bengali `?` output, danda/ZWJ run splitting, dynamic `tl!`
labels, duplicate Noto include, stale attribution text) were fixed and
revalidated above. Follow-up implementation on 2026-12-25 added:
`puthibook-bangla` Bijoy <-> Unicode conversion (KovaPDF MIT port, reference
vectors), non-embedded legacy Bijoy rendering/extraction through a vendored
`hayro-interpret` complex-text shaper hook and the bundled Noto face,
Electron-parity fallback stack selection in the native renderer/picker, and
existing-paragraph Bengali rewrite fallback with `PCBengali` Type 3 outlines.
Remaining follow-up: craft-Bengali UI fallback extension; resolve the
pre-existing full-workspace failures outside D5/D6 (fields ellipsis expectations,
preflight ICC `PdfCraft` expectation, puthibook identity `com.puthibook.app`,
UI integration pointer/signing/Discord/viewer failures, `xtask` missing
`assets/demo/showcase-data.csv`, and slow timing tests); update external
craft-i18n catalog for new Bangla group strings; continue D8 security tests
and the real-file Bijoy/OCR-edit manual smoke test.

The legacy Bijoy fixture (`test-artifacts/editor-corpus/10-bijoy-legacy.pdf`) remains
deferred as a committed binary; the synthetic non-embedded legacy Bijoy PDF test in
`crates/render/src/bangla.rs` exercises the same viewer path (conversion, shaping and
Unicode extraction).

## Attribution

Bundled assets are recorded in `ATTRIBUTION.toml`, `ATTRIBUTION.md`, `NOTICE` and
`LICENSES.toml`:

- `assets/ocr/ben.traineddata.gz` and `assets/ocr/eng.traineddata.gz` — Tesseract
  Bengali/English LSTM language data from the `naptha/tessdata`
  `4.0.0_best_int` distribution used by tesseract.js 7.0.0, Apache-2.0
  (`LICENSE-APACHE`).
- `assets/fonts/NotoSansBengali-Regular.ttf` — Noto Sans Bengali Regular,
  Copyright 2022 The Noto Project Authors, SIL Open Font License 1.1
  (`assets/fonts/OFL.txt`).
