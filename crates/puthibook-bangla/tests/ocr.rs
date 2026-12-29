//! Regression fixtures for PuthiBook's bundled Bengali/English OCR data.

#![cfg(not(target_arch = "wasm32"))]

use pdfcraft_ocr::{Line, OcrImage, RecognizeOptions, Recognizer};
use puthibook_bangla::{BUNDLED_LANGUAGES, BanglaOcr, stage_tessdata};

#[test]
fn bundled_language_metadata_names_the_bengali_and_english_packs() {
    let langs: Vec<(&str, &str, &str)> = BUNDLED_LANGUAGES.iter().map(|l| (l.code, l.tessdata_code, l.name)).collect();
    assert_eq!(langs, vec![("bn", "ben", "Bengali"), ("en", "eng", "English")]);
    assert!(BUNDLED_LANGUAGES.iter().all(|l| !l.gzip.is_empty() && l.decompressed_len > 0));
}

#[test]
fn bundled_packs_are_staged_as_tessdata_with_tsv_config() {
    let staged = stage_tessdata().expect("bundled packs must stage");
    let path = staged.path().to_path_buf();
    assert!(path.join("ben.traineddata").is_file());
    assert!(path.join("eng.traineddata").is_file());
    assert_eq!(std::fs::read(path.join("configs").join("tsv")).unwrap(), b"tessedit_create_tsv 1\n");
    assert!(staged.has_pack("ben"));
    assert!(staged.has_pack("eng"));
    assert!(!staged.has_pack("fra"));
    assert!(!staged.has_pack(""));
    for pack in BUNDLED_LANGUAGES {
        let on_disk = std::fs::metadata(path.join(format!("{}.traineddata", pack.tessdata_code))).unwrap().len();
        assert_eq!(on_disk as usize, pack.decompressed_len, "{}", pack.tessdata_code);
    }
    drop(staged);
    assert!(!path.exists(), "staged tessdata must be removed with its owner");
}

#[test]
fn an_invalid_tesseract_program_is_rejected_without_running_it() {
    let err = BanglaOcr::at("relative/tesseract".into()).err().expect("relative program path is refused");
    let msg = err.to_string();
    assert!(msg.contains("tesseract"), "{msg}");
    assert!(!msg.contains("panicked"), "{msg}");
}

/// Live Bengali/mixed recognition through the installed Tesseract binary and the staged
/// bundled packs; skipped when no Tesseract program is installed or configured.
#[test]
fn live_bengali_and_mixed_ocr_use_the_bundled_packs() {
    let Ok(ocr) = BanglaOcr::find() else {
        eprintln!("skipped: the tesseract program is not installed");
        return;
    };
    let png = include_bytes!("fixtures/bangla-ocr.png");
    let decoded = craft_image_codecs::decode(png).expect("fixture PNG decodes");
    let (width, height) = (decoded.width(), decoded.height());
    let image = OcrImage::new(width, height, decoded.to_rgba8()).expect("fixture image shape");
    let lines = ocr.recognize(&image, &RecognizeOptions { language: "bn+en".into() }).expect("live Bengali+English OCR succeeds");
    let text = lines.iter().map(Line::text).collect::<Vec<_>>().join(" ");
    for expected in ["বাংলা", "সাহিত্য", "Mixed", "English", "২০২৬"] {
        assert!(text.contains(expected), "missing {expected:?} in live OCR text {text:?}");
    }
    assert!(!text.contains('\u{fffd}'), "live OCR returned replacement characters: {text:?}");
}
