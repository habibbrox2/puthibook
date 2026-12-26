//! Regression fixtures for PuthiBook's Bijoy/Unicode font classification and fallback stacks.

use puthibook_bangla::bijoy::{BIJOY_STACK, UNICODE_BENGALI_STACK, classify_font_family, css_font_family, dedupe_fonts, script_fonts};

#[test]
fn recognizes_legacy_bijoy_families() {
    for name in ["SutonnyMJ", "SutonnyOMJ", "SutonnySushreeMJ", "TonnyBanglaMJ", "SomeBijoyFont", "Boron", "Anonno", "  SutonnyMJ  "] {
        let c = classify_font_family(name);
        assert!(c.bijoy, "{name:?} should be classified as Bijoy");
        assert!(!c.bengali, "{name:?} must not also be a Unicode Bangla family");
    }
}

#[test]
fn recognizes_bengali_unicode_families() {
    for name in [
        "Nirmala UI",
        "Noto Sans Bengali",
        "Kalpurush",
        "SolaimanLipi",
        "Siyam Rupali",
        "SiyamRupali",
        "Vrinda",
        "Hind Siliguri",
        "HindSiliguri",
        "Baloo Da",
        "BalooDa",
        "Noyon",
        "Shanto",
    ] {
        let c = classify_font_family(name);
        assert!(c.bengali, "{name:?} should be classified as Unicode Bengali");
        assert!(!c.bijoy, "{name:?} must not be classified as Bijoy");
    }
}

#[test]
fn general_fonts_are_neither_bijoy_nor_unicode_bengali() {
    for name in ["Arial", "Segoe UI", "Helvetica", "", "   "] {
        let c = classify_font_family(name);
        assert!(!c.bijoy && !c.bengali, "{name:?} -> {c:?}");
    }
}

#[test]
fn dedupe_merges_styles_case_insensitively_and_classifies() {
    let entries = vec![
        ("Arial".to_string(), vec!["Regular".to_string()]),
        ("arial".to_string(), vec!["Bold".to_string(), "Regular".to_string()]),
        ("SutonnyMJ".to_string(), vec!["Regular".to_string()]),
        ("  ".to_string(), vec![]),
        ("Noto Sans Bengali".to_string(), vec!["Regular".to_string()]),
    ];
    let fonts = dedupe_fonts(&entries);
    let families: Vec<&str> = fonts.iter().map(|f| f.family.as_str()).collect();
    assert_eq!(families, ["Arial", "Noto Sans Bengali", "SutonnyMJ"]);
    assert_eq!(fonts[0].styles, ["Regular", "Bold"]);
    assert!(!fonts[0].bijoy && !fonts[0].bengali);
    assert!(fonts[1].bengali && !fonts[1].bijoy);
    assert!(fonts[2].bijoy && !fonts[2].bengali);
}

#[test]
fn bijoy_fallback_stack_never_falls_through_to_unicode_bengali_fonts() {
    let css = css_font_family("SutonnyMJ");
    assert!(css.starts_with("\"SutonnyMJ\",\"SutonnyMJ\",\"SutonnyOMJ\",\"SutonnySushreeMJ\",\"TonnyBanglaMJ\""), "{css}");
    for name in UNICODE_BENGALI_STACK {
        assert!(!css.contains(name), "Bijoy stack leaked {name:?}: {css}");
    }
    for name in BIJOY_STACK {
        assert!(css.contains(name) || name == "SutonnyMJ", "Bijoy stack lacks {name:?}: {css}");
    }
}

#[test]
fn script_stacks_match_electron_parity_helpers() {
    for name in BIJOY_STACK {
        assert_eq!(script_fonts(name), BIJOY_STACK);
    }
    for name in UNICODE_BENGALI_STACK {
        assert_eq!(script_fonts(name), UNICODE_BENGALI_STACK);
    }
    assert_eq!(script_fonts("Noto Sans Bengali"), UNICODE_BENGALI_STACK);
}

#[test]
fn unicode_bengali_fallback_stack_never_includes_bijoy_fonts() {
    let css = css_font_family("Kalpurush");
    assert!(css.starts_with("\"Kalpurush\",\"Nirmala UI\""), "{css}");
    for name in BIJOY_STACK {
        assert!(!css.contains(name), "Unicode stack leaked Bijoy font {name:?}: {css}");
    }
    for name in UNICODE_BENGALI_STACK {
        assert!(css.contains(name), "Unicode stack lacks {name:?}: {css}");
    }
}

#[test]
fn empty_font_uses_nirmala_ui_and_quotes_are_escaped() {
    assert!(css_font_family("  ").starts_with("\"Nirmala UI\",\"Nirmala UI\",\"Vrinda\""));
    assert!(css_font_family("Bad\"Font").starts_with("\"Bad\\\"Font\","));
    assert!(css_font_family("Back\\Slash").starts_with("\"Back\\\\Slash\","));
    assert!(css_font_family("SutonnyMJ").ends_with(",\"Segoe UI\",\"Arial\",sans-serif"));
}
