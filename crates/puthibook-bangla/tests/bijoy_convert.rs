//! Regression suite for the pure-Rust Bijoy <-> Unicode conversion port.
//! Vectors come from the MIT-licensed KovaPDF `bijoy-unicode` project.

use puthibook_bangla::bijoy_convert::{
    ToBijoyOptions, ToUnicodeOptions, bijoy_pdf_text_to_unicode, bijoy_to_unicode, bijoy_to_unicode_with, decode_pdf_bytes, is_bijoy_font,
    unicode_to_bijoy, unicode_to_bijoy_with,
};

include!("support/bijoy_convert_vectors.rs");

#[test]
fn all_reference_to_unicode_vectors_match() {
    let mut failed = Vec::new();
    for &(input, expected) in TO_UNICODE_VECTORS {
        let got = bijoy_to_unicode(input);
        if got != expected {
            failed.push(format!("{input:?}: got {got:?}, expected {expected:?}"));
        }
    }
    assert!(failed.is_empty(), "{} mismatches:\n{}", failed.len(), failed.join("\n"));
}

#[test]
fn all_reference_to_bijoy_vectors_match() {
    let mut failed = Vec::new();
    for &(input, expected) in TO_BIJOY_VECTORS {
        let got = unicode_to_bijoy(input);
        if got != expected {
            failed.push(format!("{input:?}: got {got:?}, expected {expected:?}"));
        }
    }
    assert!(failed.is_empty(), "{} mismatches:\n{}", failed.len(), failed.join("\n"));
}

#[test]
fn all_reference_font_name_vectors_match() {
    for &(name, expected) in IS_BIJOY_FONT_VECTORS {
        assert_eq!(is_bijoy_font(name), expected, "font name {name:?}");
    }
}

#[test]
fn readme_examples_round_trip() {
    assert_eq!(bijoy_to_unicode("Avgvi †mvbvi evsjv"), "আমার সোনার বাংলা");
    assert_eq!(unicode_to_bijoy("আমার সোনার বাংলা"), "Avgvi †mvbvi evsjv");
    assert_eq!(unicode_to_bijoy_with("শিক্ষা", ToBijoyOptions { classic: true }), "wk¶v");
    assert_eq!(unicode_to_bijoy_with("শিক্ষা", ToBijoyOptions { classic: false }), "wkÿv");
}

#[test]
fn keep_english_preserves_words_urls_and_files() {
    let opt = ToUnicodeOptions { keep_english: true, precomposed: false, visarga_colon: false };
    for (input, expected) in [
        ("GB file wU download Kiæb", "এই file টি download করুন"),
        ("Microsoft Word G wjLyb", "Microsoft Word এ লিখুন"),
        ("Avgvi Google Chrome e¨envi Kwi", "আমার Google Chrome ব্যবহার করি"),
        ("Avgvi email: user@example.com Ges website www.kovapdf.com", "আমার email: user@example.com এবং website www.kovapdf.com"),
        ("report.pdf dvBjwU Lyjyb", "report.pdf ফাইলটি খুলুন"),
        ("This is a big problem for the users", "This is a big problem for the users"),
        ("NGO I UNDP Gi cÖwZwbwa", "NGO ও UNDP এর প্রতিনিধি"),
        ("Windows 10 G PDF Converter", "Windows 10 এ PDF Converter"),
        ("Facebook, YouTube I WhatsApp", "Facebook, YouTube ও WhatsApp"),
        ("Avgvi 8 GB RAM Av‡Q", "আমার 8 GB RAM আছে"),
        ("2| GB Av‡`k", "২। এই আদেশ"),
        ("Avwg I Zzwg", "আমি ও তুমি"),
        ("mKvj 10 Uvq", "সকাল ১০ টায়"),
        ("I am fine, thank you", "I am fine, thank you"),
        ("(Post Retirement Leave) QzwU gÄyi Kiv nÕj|", "(Post Retirement Leave) ছুটি মঞ্জুর করা হ’ল।"),
        ("Gi beg †MÖWfz³", "এর নবম গ্রেডভুক্ত"),
    ] {
        assert_eq!(bijoy_to_unicode_with(input, opt).text, expected, "{input:?}");
    }
}

#[test]
fn nukta_and_visarga_options() {
    let pre = ToUnicodeOptions { precomposed: true, ..ToUnicodeOptions::default() };
    assert_eq!(bijoy_to_unicode_with("evwo Avlvp Avqbv", pre).text, "বাড়ি আষাঢ় আয়না");
    assert_eq!(bijoy_to_unicode("evwo Avlvp Avqbv"), "বা\u{09a1}\u{09bc}ি আষা\u{09a2}\u{09bc} আয\u{09bc}না");
    let colon = ToUnicodeOptions { visarga_colon: true, ..ToUnicodeOptions::default() };
    assert_eq!(bijoy_to_unicode_with("welq t mfv", colon).text, "বিষয় : সভা");
}

#[test]
fn classic_flavour_differs_for_widened_conjuncts() {
    let classic = ToBijoyOptions { classic: true };
    for (input, expected) in [
        ("শিক্ষা অন্তর রুমাল খণ্ড পল্লী আত্মা", "wk¶v Aš—i i“gvj LÊ cj¬x AvÍv"),
        ("সুস্থ থাকুন, স্বাস্থ্যবিধি মেনে চলুন।", "my¯’ _vKzb, ¯^v¯’¨wewa †g‡b Pjyb|"),
        ("রূপকথা রুমাল ক্ষমা", "iƒcK_v i“gvj ¶gv"),
    ] {
        assert_eq!(unicode_to_bijoy_with(input, classic), expected, "{input:?}");
    }
}

#[test]
fn report_lists_unknown_and_kept_english() {
    let report = bijoy_to_unicode_with("Avwg 😀 €", ToUnicodeOptions::default());
    assert_eq!(report.text, "আমি 😀 €");
    assert_eq!(report.unknown, ["😀", "€"]);
    let report = bijoy_to_unicode_with("Avgvi 8 GB RAM Av‡Q", ToUnicodeOptions { keep_english: true, ..ToUnicodeOptions::default() });
    assert_eq!(report.text, "আমার 8 GB RAM আছে");
    assert_eq!(report.kept_english, ["GB", "RAM"]);
    assert!(report.unknown.is_empty());
}

#[test]
fn pdf_bytes_decode_cp1252_and_convert() {
    assert_eq!(decode_pdf_bytes(b"Avgvi \x86mvbvi"), "Avgvi †mvbvi");
    assert_eq!(bijoy_pdf_text_to_unicode(b"Avgvi \x86mvbvi evsjv"), "আমার সোনার বাংলা");
    assert_eq!(bijoy_pdf_text_to_unicode(b"report.pdf dvBjwU Lyjyb"), "report.pdf ফাইলটি খুলুন");
}

#[test]
fn astral_text_passes_through_both_directions() {
    assert_eq!(bijoy_to_unicode("Avwg 😀"), "আমি 😀");
    assert_eq!(unicode_to_bijoy("আমি 😀"), "Avwg 😀");
}
