//! PuthiBook-owned Bangla/Bijoy font classification and fallback helpers.
//!
//! Mirrors the classification and fallback rules that shipped in the Electron
//! PuthiBook app (`src/system-fonts.js` and `src/renderer.js`): legacy Bijoy
//! fonts fall back only to Bijoy/generic faces, and Unicode Bangla fonts fall back
//! only to Unicode Bangla/generic faces.

/// The bundled Unicode Bangla fallback stack, in Electron PuthiBook order.
pub const UNICODE_BENGALI_STACK: [&str; 7] =
    ["Nirmala UI", "Vrinda", "Noto Sans Bengali", "Kalpurush", "SolaimanLipi", "Siyam Rupali", "Hind Siliguri"];

/// The legacy Bijoy fallback stack; deliberately contains no Unicode Bangla face.
pub const BIJOY_STACK: [&str; 4] = ["SutonnyMJ", "SutonnyOMJ", "SutonnySushreeMJ", "TonnyBanglaMJ"];

/// The final generic UI fallbacks shared by both Bangla stacks.
pub const GENERIC_STACK: [&str; 3] = ["Segoe UI", "Arial", "sans-serif"];

/// Whether an installed font family is a legacy Bijoy or Unicode Bangla face.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct FontClass {
    /// Legacy Bijoy encoding (`SutonnyMJ`, `TonnyBanglaMJ`, `Bijoy`, `Boron`, `Anonno`, …).
    pub bijoy: bool,
    /// Unicode Bangla family (`Nirmala UI`, `Noto Sans Bengali`, `Kalpurush`, …).
    pub bengali: bool,
}

/// A de-duplicated installed font family, classified for the font picker.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SystemFont {
    pub family: String,
    pub styles: Vec<String>,
    pub bijoy: bool,
    pub bengali: bool,
}

/// Classify a font family name: legacy Bijoy vs Unicode Bangla vs neither.
///
/// The name is trimmed and matched case-insensitively, matching the Electron
/// `classifyFontFamily` rules (`MJ`/`OMJ` suffix, `Sutonny`, `TonnyBangla`,
/// `Bijoy`, `Boron`, `Anonno`; Unicode families such as `Nirmala UI`,
/// `Noto Sans Bengali`, `Kalpurush`, `SolaimanLipi`, `Siyam Rupali`,
/// `Hind Siliguri`, `Baloo Da`, `Noyon`, `Shanto`).
#[must_use]
pub fn classify_font_family(family: &str) -> FontClass {
    let name = family.trim();
    if name.is_empty() {
        return FontClass::default();
    }
    let lower = name.to_ascii_lowercase();
    let compact: String = lower.chars().filter(|c| !c.is_whitespace()).collect();
    let bijoy = lower.ends_with("mj") || ["sutonny", "tonnybangla", "bijoy", "boron", "anonno"].iter().any(|needle| lower.contains(needle));
    let bengali = !bijoy
        && ["nirmala", "vrinda", "bengali", "bangla", "kalpurush", "solaimanlipi", "siyamrupali", "hindsiliguri", "balooda", "noyon", "shanto"]
            .iter()
            .any(|needle| compact.contains(needle));
    FontClass { bijoy, bengali }
}

/// Whether `family` is a legacy Bijoy Bangla font.
#[must_use]
pub fn is_bijoy_font(family: &str) -> bool {
    classify_font_family(family).bijoy
}

/// Whether `family` is a Unicode Bangla font.
#[must_use]
pub fn is_unicode_bengali_font(family: &str) -> bool {
    classify_font_family(family).bengali
}

/// De-duplicate installed font families case-insensitively, merging style lists
/// and carrying each family's Bijoy/Unicode-Bangla classification.
#[must_use]
pub fn dedupe_fonts(entries: &[(String, Vec<String>)]) -> Vec<SystemFont> {
    use std::collections::BTreeMap;

    let mut by_key: BTreeMap<String, SystemFont> = BTreeMap::new();
    for (family, styles) in entries {
        let family = family.trim();
        if family.is_empty() {
            continue;
        }
        let key = family.to_lowercase();
        let entry = by_key.entry(key).or_insert_with(|| {
            let class = classify_font_family(family);
            SystemFont { family: family.to_string(), styles: Vec::new(), bijoy: class.bijoy, bengali: class.bengali }
        });
        for style in styles {
            let style = style.trim();
            if !style.is_empty() && !entry.styles.iter().any(|have| have == style) {
                entry.styles.push(style.to_string());
            }
        }
    }
    by_key.into_values().collect()
}

/// The script-specific fallback stack for `family`: legacy Bijoy families use
/// [`BIJOY_STACK`], every other family uses [`UNICODE_BENGALI_STACK`].
#[must_use]
pub fn script_fonts(family: &str) -> &'static [&'static str] {
    if classify_font_family(family).bijoy { &BIJOY_STACK } else { &UNICODE_BENGALI_STACK }
}

/// The fallback families tried after the selected family: the script-specific
/// stack (Bijoy or Unicode Bangla) followed by the generic UI faces.
#[must_use]
pub fn fallback_fonts(family: &str) -> Vec<&'static str> {
    script_fonts(family).iter().copied().chain(GENERIC_STACK.iter().copied()).collect()
}

/// CSS-quote a font family name, escaping embedded quotes and backslashes.
fn quote_font_name(name: &str) -> String {
    let mut out = String::with_capacity(name.len() + 2);
    out.push('"');
    for ch in name.chars() {
        if matches!(ch, '"' | '\\') {
            out.push('\\');
        }
        out.push(ch);
    }
    out.push('"');
    out
}

/// Build the CSS font-family value for a selected font, matching Electron
/// PuthiBook's `fontFamilyFor` (including its quote escaping and separate
/// Bijoy/Unicode fallback stacks).
#[must_use]
pub fn css_font_family(font: &str) -> String {
    let name = if font.trim().is_empty() { "Nirmala UI" } else { font.trim() };
    let mut out = quote_font_name(name);
    for fallback in fallback_fonts(name) {
        out.push(',');
        if fallback == "sans-serif" {
            out.push_str(fallback);
        } else {
            out.push_str(&quote_font_name(fallback));
        }
    }
    out
}
