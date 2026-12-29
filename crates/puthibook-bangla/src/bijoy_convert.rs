//! Bijoy (SutonnyMJ ANSI) <-> Unicode Bangla conversion.
//!
//! This is a Rust port of the MIT-licensed KovaPDF `bijoy-unicode` engine
//! (<https://github.com/KovaPDF/bijoy-unicode>, Copyright (c) 2026 KovaPDF).
//! The tables in [`super::bijoy_tables`] are generated from that project's
//! `python/src/bijoy_unicode/_tables.py`; the logic follows `_engine.py`
//! rule for rule, including visual/logical reordering, conjuncts, pre-base
//! vowels, two Bijoy code generations and the `keepEnglish` token heuristic.

use std::collections::HashSet;
use std::sync::LazyLock;

use super::bijoy_tables as T;

const C_HAS: u16 = 0x09CD;
const C_NUKTA: u16 = 0x09BC;
const C_ZWJ: u16 = 0x200D;
const C_ZWNJ: u16 = 0x200C;
const C_RA: u16 = 0x09B0;
const C_E: u16 = 0x09C7;
const C_AA: u16 = 0x09BE;
const C_AU: u16 = 0x09D7;
const C_CHANDRA: u16 = 0x0981;
const C_U: u16 = 0x09C1;
const C_UU: u16 = 0x09C2;
const C_RI: u16 = 0x09C3;
const C_REF: u16 = 0xE000;

const CU_TA: u16 = 0x09A4;
const CU_THA: u16 = 0x09A5;
const CU_MA: u16 = 0x09AE;
const CU_NA: u16 = 0x09A8;
const CU_LA: u16 = 0x09B2;
const CU_SA: u16 = 0x09B8;
const CU_NNA: u16 = 0x09A3;
const CU_DDA: u16 = 0x09A1;
const CU_CA: u16 = 0x099A;
const CU_YA: u16 = 0x09AF;

const TAB_SIZE: usize = 0x2300;
const F_SECOND: u8 = 1;
const F_FIRST: u8 = 2;
const F_DIGITSYM: u8 = 4;
const F_STANDALONE: u8 = 8;
const F_LETTERSTART: u8 = 16;
const F_CONSSTART: u8 = 32;
const F_CTX: u8 = 64;

/// Options for [`bijoy_to_unicode_with`].
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct ToUnicodeOptions {
    /// Leave detected English words/URLs/file names in Latin instead of decoding
    /// their letters as Bijoy codes.
    pub keep_english: bool,
    /// Emit precomposed ড়/ঢ়/য় (U+09DC/DD/DF); default splits them into base + nukta.
    pub precomposed: bool,
    /// A lone `t` between spaces becomes `:` instead of the Bangla visarga.
    pub visarga_colon: bool,
}

/// Options for [`unicode_to_bijoy_with`].
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct ToBijoyOptions {
    /// Use the older Bijoy 2000 glyph choices where they differ.
    pub classic: bool,
}

/// Result of a conversion that can report kept English and unknown input.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct ConvertReport {
    pub text: String,
    pub kept_english: Vec<String>,
    pub unknown: Vec<String>,
}

/// Convert Bijoy text to Unicode Bangla with default options.
#[must_use]
pub fn bijoy_to_unicode(text: &str) -> String {
    bijoy_to_unicode_with(text, ToUnicodeOptions::default()).text
}

/// Convert Bijoy text to Unicode Bangla, reporting kept English and unknown input.
#[must_use]
pub fn bijoy_to_unicode_with(text: &str, options: ToUnicodeOptions) -> ConvertReport {
    if text.is_empty() {
        return ConvertReport::default();
    }
    let src = units(text);
    let folded = fold_input(&src);
    let mut kept_english = Vec::new();
    let keep = if options.keep_english { find_english(&folded, &mut kept_english) } else { None };
    let mut unknown = Vec::new();
    let out = decode_bijoy(&src, keep.as_deref(), Some(&mut unknown), !options.precomposed, options.visarga_colon);
    let mut unknown_out: Vec<String> = Vec::new();
    let mut seen_unknown = std::collections::HashSet::new();
    let mut at = 0usize;
    while at < unknown.len() && unknown_out.len() < 500 {
        let unit = unknown[at];
        let text = if (0xD800..=0xDBFF).contains(&unit) && unknown.get(at + 1).is_some_and(|next| (0xDC00..=0xDFFF).contains(next)) {
            let s = text_of(&unknown[at..at + 2]);
            at += 2;
            s
        } else {
            at += 1;
            text_of(&[unit])
        };
        if seen_unknown.insert(text.clone()) {
            unknown_out.push(text);
        }
    }
    ConvertReport { text: text_of(&out), kept_english: kept_english.iter().map(|w| text_of(w)).collect(), unknown: unknown_out }
}

/// Convert Unicode Bangla text to Bijoy (modern flavour); non-Bangla text is left alone.
#[must_use]
pub fn unicode_to_bijoy(text: &str) -> String {
    unicode_to_bijoy_with(text, ToBijoyOptions::default())
}

/// Convert Unicode Bangla text to Bijoy with the chosen flavour.
#[must_use]
pub fn unicode_to_bijoy_with(text: &str, options: ToBijoyOptions) -> String {
    if text.is_empty() {
        return String::new();
    }
    encode_unicode(text, options.classic, None)
}

/// Decode raw PDF/WinAnsi bytes to Unicode characters (CP1252 C1 range), without
/// interpreting them as Bijoy yet.
#[must_use]
pub fn decode_pdf_bytes(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len());
    for &byte in bytes {
        if (0x80..=0x9F).contains(&byte) {
            out.push(T::CP1252_C1[usize::from(byte - 0x80)].unwrap_or('\u{FFFD}'));
        } else {
            out.push(char::from(byte));
        }
    }
    out
}

/// Decode a legacy Bijoy PDF string (raw content bytes) to Unicode Bangla,
/// keeping detected English words/URLs/file names intact.
#[must_use]
pub fn bijoy_pdf_text_to_unicode(bytes: &[u8]) -> String {
    let decoded = decode_pdf_bytes(bytes);
    bijoy_to_unicode_with(&decoded, ToUnicodeOptions { keep_english: true, ..ToUnicodeOptions::default() }).text
}

/// Whether `name` identifies a Bijoy (SutonnyMJ and relatives) font family.
/// Subset prefixes, style suffixes and numeric suffixes are ignored.
#[must_use]
pub fn is_bijoy_font(name: &str) -> bool {
    let mut n = name.trim_matches(|c: char| is_js_trim(c)).to_string();
    // Strip a PDF subset prefix (`ABCDEF+`) at the start only.
    if n.len() >= 7 {
        let bytes = n.as_bytes();
        if bytes.get(6) == Some(&b'+') && bytes[..6].iter().all(u8::is_ascii_uppercase) {
            n = n[7..].to_string();
        }
    }
    if let Some((head, _)) = n.split_once(',') {
        n = head.to_string();
    }
    // Trailing -NNN suffix.
    if let Some((head, tail)) = n.rsplit_once('-')
        && tail.len() >= 3
        && tail.bytes().all(|b| b.is_ascii_digit())
    {
        n = head.to_string();
    }
    // Style suffixes like -Bold, _Italic, BoldItalic.
    n = strip_style_suffix(&n);
    // Remove separators and lowercase.
    let compact: String = n.chars().filter(|c| !matches!(c, '-' | '_') && !c.is_whitespace()).map(|c| c.to_ascii_lowercase()).collect();
    if compact.is_empty() {
        return false;
    }
    if T::BIJOY_FONT_NAMES.iter().any(|f| f.eq_ignore_ascii_case(&compact)) {
        return true;
    }
    // `[a-z]{2,}o?mj$`
    let Some(stem) = compact.strip_suffix("mj") else { return false };
    let stem = stem.strip_suffix('o').unwrap_or(stem);
    stem.len() >= 2 && stem.bytes().all(|b| b.is_ascii_lowercase())
}

fn strip_style_suffix(name: &str) -> String {
    let mut n = name.to_string();
    for _ in 0..2 {
        let Some(pos) = n.rfind(|c| matches!(c, '-' | '_') || c.is_whitespace()) else { break };
        let tail = n[pos..].trim_start_matches(|c| matches!(c, '-' | '_') || c.is_whitespace());
        let lower = tail.to_ascii_lowercase();
        let style_ok = matches!(
            lower.as_str(),
            "bold"
                | "italic"
                | "oblique"
                | "regular"
                | "normal"
                | "light"
                | "medium"
                | "semibold"
                | "black"
                | "condensed"
                | "narrow"
                | "bolditalic"
                | "boldoblique"
        ) || {
            let mut rest = lower.as_str();
            let mut any = false;
            while !rest.is_empty() {
                if let Some(next) = rest.strip_prefix("bold") {
                    rest = next;
                    any = true;
                } else if let Some(next) = rest.strip_prefix("italic") {
                    rest = next;
                    any = true;
                } else if let Some(next) = rest.strip_prefix("oblique") {
                    rest = next;
                    any = true;
                } else if let Some(next) = rest.strip_prefix("regular") {
                    rest = next;
                    any = true;
                } else {
                    break;
                }
            }
            any && rest.is_empty()
        };
        if style_ok {
            n.truncate(pos);
        } else {
            break;
        }
    }
    n
}

fn is_js_trim(c: char) -> bool {
    matches!(
        c,
        '\t' | '\n'
            | '\u{0b}'
            | '\u{0c}'
            | '\r'
            | ' '
            | '\u{a0}'
            | '\u{1680}'
            | '\u{2028}'
            | '\u{2029}'
            | '\u{202f}'
            | '\u{205f}'
            | '\u{3000}'
            | '\u{feff}'
    ) || ('\u{2000}'..='\u{200a}').contains(&c)
}

// ---------------------------------------------------------------------------
// UTF-16 helpers and tables
// ---------------------------------------------------------------------------

fn units(s: &str) -> Vec<u16> {
    s.encode_utf16().collect()
}

fn text_of(units: &[u16]) -> String {
    String::from_utf16_lossy(units)
}

fn char_of(c: u16) -> char {
    char::from_u32(u32::from(c)).unwrap_or('\u{FFFD}')
}

fn is_bangla_char(c: u16) -> bool {
    (0x0980..=0x09FF).contains(&c)
}

fn is_space_code(c: u16) -> bool {
    matches!(c, 32 | 9 | 10 | 13 | 11 | 12 | 0xA0 | 0x2028 | 0x2029 | 0x3000) || (0x2000..=0x200A).contains(&c)
}

fn is_digit_code(c: u16) -> bool {
    (48..=57).contains(&c)
}

fn cons_code(c: u16) -> bool {
    if (0x0995..=0x09B9).contains(&c) {
        return c != 0x09A9 && c != 0x09B1 && !(0x09B3..=0x09B5).contains(&c);
    }
    matches!(c, 0x09DC | 0x09DD | 0x09DF)
}

fn pre_kar_code(c: u16) -> bool {
    matches!(c, 0x09BF | C_E | 0x09C8)
}

fn post_kar_code(c: u16) -> bool {
    c == C_AA || (0x09C0..=0x09C4).contains(&c) || c == C_AU || c == 0x09CB || c == 0x09CC
}

fn vowel_letter_code(c: u16) -> bool {
    (0x0985..=0x0994).contains(&c) && !matches!(c, 0x098D | 0x098E | 0x0991 | 0x0992)
}

fn bangla_letterish(c: u16) -> bool {
    (0x0980..=0x09FF).contains(&c) && !(0x09E6..=0x09EF).contains(&c)
}

fn b2u(c: u16) -> Option<&'static [u16]> {
    T::BIJOY_TO_UNICODE.binary_search_by_key(&c, |(k, _)| *k).ok().map(|i| T::BIJOY_TO_UNICODE[i].1)
}

fn flag_table() -> &'static [u8; TAB_SIZE] {
    static FLAGS: LazyLock<[u8; TAB_SIZE]> = LazyLock::new(|| {
        let mut flags = [0u8; TAB_SIZE];
        for &(code, vals) in T::BIJOY_TO_UNICODE {
            let code = usize::from(code);
            if code >= TAB_SIZE || vals.is_empty() {
                continue;
            }
            if cons_code(vals[0]) {
                flags[code] |= F_LETTERSTART | F_CONSSTART;
            } else if vals[0] == C_HAS {
                flags[code] |= F_LETTERSTART;
            }
        }
        let set = |flags: &mut [u8; TAB_SIZE], chars: &str, f: u8| {
            for ch in chars.chars() {
                let mut buf = [0u16; 2];
                let u = ch.encode_utf16(&mut buf);
                if u.len() == 1 {
                    flags[usize::from(u[0])] |= f;
                }
            }
        };
        set(&mut flags, "ÍæøÐ", F_LETTERSTART | F_CONSSTART);
        set(&mut flags, "—@−", F_LETTERSTART);
        set(&mut flags, "¨ªÖ«^Ÿ¡¦¢£¥§¬­œèú‹Œ¿−", F_SECOND);
        set(&mut flags, "¤®¯š›˜™•”", F_FIRST);
        set(&mut flags, "×±°µ¹²³¼½¾", F_DIGITSYM);
        set(&mut flags, "·°±×÷¹²³¼½¾»§", F_STANDALONE);
        set(&mut flags, "©Í@æøÐ“–‚ƒ~„…‘’—”&÷¶t", F_CTX);
        flags
    });
    &FLAGS
}

fn fold_input_char(c: u16) -> Option<u16> {
    if (0x80..=0x9F).contains(&c) {
        return T::CP1252_C1[usize::from(c - 0x80)].map(|ch| ch as u16);
    }
    if (0xF020..=0xF0FF).contains(&c) {
        let b = c - 0xF000;
        if (0x80..=0x9F).contains(&b) {
            return T::CP1252_C1[usize::from(b - 0x80)].map(|ch| ch as u16);
        }
        return Some(b);
    }
    if c == 0x03BC {
        return Some(0x00B5);
    }
    None
}

fn fold_input(src: &[u16]) -> Vec<u16> {
    src.iter().map(|&c| fold_input_char(c).unwrap_or(c)).collect()
}

// ---------------------------------------------------------------------------
// Bijoy -> Unicode
// ---------------------------------------------------------------------------

struct MapState {
    a: Vec<u16>,
    o: Vec<u8>,
    last: u16,
}

impl MapState {
    fn new() -> Self {
        Self { a: Vec::new(), o: Vec::new(), last: 0 }
    }

    fn push(&mut self, c: u16) {
        if c == C_HAS && self.last == C_HAS {
            return;
        }
        self.a.push(c);
        self.o.push(0);
        self.last = c;
    }

    fn push_all(&mut self, cs: &[u16]) {
        for &x in cs {
            self.push(x);
        }
    }

    fn opaque(&mut self, c: u16) {
        self.a.push(c);
        self.o.push(1);
        self.last = 0;
    }

    fn last_is_cons(&self) -> bool {
        cons_code(self.last) || self.last == C_NUKTA
    }

    fn last_is_cons_or_has(&self) -> bool {
        self.last_is_cons() || self.last == C_HAS
    }

    fn last_is_bangla(&self) -> bool {
        bangla_letterish(self.last)
    }
}

fn map_bijoy(s: &[u16], keep: Option<&[bool]>, mut unknown: Option<&mut Vec<u16>>, visarga_colon: bool) -> MapState {
    let n = s.len();
    let flags = flag_table();
    let mut st = MapState::new();
    let kept = |i: usize| -> bool { keep.is_some_and(|k| i < n && k.get(i).copied().unwrap_or(false)) };
    let space_at = |i: isize| -> bool { if i < 0 || i as usize >= n { true } else { is_space_code(s[i as usize]) } };
    let mut i = 0usize;
    while i < n {
        if kept(i) {
            st.opaque(s[i]);
            i += 1;
            continue;
        }
        let c = s[i];
        let nx: i32 = if i + 1 < n && !kept(i + 1) { i32::from(s[i + 1]) } else { -1 };

        if c == 0x41 && nx == 0x76 {
            st.push(0x0986);
            i += 2;
            continue;
        }
        if c == 0x69 && nx == 0xA8 {
            st.push(C_RA);
            st.a.push(C_ZWJ);
            st.o.push(0);
            st.last = C_ZWJ;
            st.push(C_HAS);
            st.push(CU_YA);
            i += 2;
            continue;
        }

        let fl = if usize::from(c) < TAB_SIZE { flags[usize::from(c)] } else { 0 };
        if fl == 0 || fl == F_LETTERSTART || fl == (F_LETTERSTART | F_CONSSTART) {
            if let Some(v0) = b2u(c) {
                if v0.len() == 1 {
                    let cc = v0[0];
                    if !(cc == C_HAS && st.last == C_HAS) {
                        st.a.push(cc);
                        st.o.push(0);
                        st.last = cc;
                    }
                } else {
                    st.push_all(v0);
                }
                i += 1;
                continue;
            }
        }
        if fl & F_STANDALONE != 0 {
            let after = space_at(i as isize + 1) || kept(i + 1) || (nx >= 0 && ",.;:!?)]".contains(char_of(nx as u16)));
            if (space_at(i as isize - 1) || (i > 0 && kept(i - 1))) && after {
                st.opaque(c);
                i += 1;
                continue;
            }
        }

        if fl & F_CTX != 0 {
            let mut handled = true;
            match c {
                0xA9 => {
                    if st.last_is_cons() || post_kar_code(st.last) {
                        st.a.push(C_REF);
                        st.o.push(0);
                    } else {
                        st.opaque(c);
                    }
                }
                0xCD => {
                    if st.last == C_HAS {
                        st.push(CU_TA);
                    } else if st.last_is_bangla() {
                        st.push_all(&[CU_TA, C_HAS, CU_MA]);
                    } else {
                        st.opaque(c);
                    }
                }
                0x40 => {
                    if st.last == C_HAS {
                        st.push(CU_TA);
                    } else {
                        st.opaque(c);
                    }
                }
                0xE6 => {
                    if st.last == C_RA {
                        st.push(C_U);
                    } else if st.last_is_bangla() {
                        st.push_all(&[CU_MA, C_HAS, CU_NA]);
                    } else {
                        st.opaque(c);
                    }
                }
                0xF8 => {
                    if st.last_is_cons_or_has() {
                        st.push_all(&[C_HAS, CU_LA]);
                    } else {
                        st.push_all(&[CU_SA, C_HAS, CU_NA]);
                    }
                }
                0xD0 => {
                    if st.last_is_bangla() {
                        st.push_all(&[CU_NNA, C_HAS, CU_DDA]);
                    } else {
                        st.opaque(0x2013);
                    }
                }
                0x201C | 0x2013 => {
                    if st.last_is_cons() {
                        st.push(C_U);
                    } else {
                        st.opaque(c);
                    }
                }
                0x201A | 0x192 | 0x7E => {
                    if st.last_is_cons() {
                        st.push(C_UU);
                    } else {
                        st.opaque(c);
                    }
                }
                0x201E | 0x2026 => {
                    if st.last_is_cons() {
                        st.push(C_RI);
                    } else {
                        st.opaque(c);
                    }
                }
                0x2018 => {
                    if st.last == C_HAS {
                        st.push(CU_TA);
                        st.push(C_U);
                    } else {
                        st.opaque(c);
                    }
                }
                0x2019 => {
                    if st.last == C_HAS {
                        st.push(CU_THA);
                    } else {
                        st.opaque(c);
                    }
                }
                0x2014 => {
                    if st.last == C_HAS {
                        st.push(CU_TA);
                    } else {
                        st.opaque(c);
                    }
                }
                0x201D => {
                    if nx == 0x50 || nx == 0x51 || nx == 0x54 {
                        st.push(CU_CA);
                        st.push(C_HAS);
                    } else {
                        st.opaque(c);
                    }
                }
                0x26 => {
                    if st.last_is_cons() {
                        st.push(C_HAS);
                        if nx >= 0 && (nx as usize) < TAB_SIZE && flags[nx as usize] & F_CONSSTART != 0 {
                            st.a.push(C_ZWJ);
                            st.o.push(0);
                            st.last = C_ZWJ;
                        }
                    } else {
                        st.opaque(c);
                    }
                }
                0xF7 => {
                    let mut a = i as isize - 1;
                    while a >= 0 && s[a as usize] == 32 {
                        a -= 1;
                    }
                    let mut b = i + 1;
                    while b < n && s[b] == 32 {
                        b += 1;
                    }
                    if a >= 0 && b < n && is_digit_code(s[a as usize]) && is_digit_code(s[b]) {
                        st.opaque(c);
                    } else if let Some(v) = b2u(c) {
                        st.push_all(v);
                    } else {
                        st.opaque(c);
                    }
                }
                0xB6 => {
                    if space_at(i as isize - 1) && space_at(i as isize + 1) {
                        st.opaque(c);
                    } else if let Some(v) = b2u(c) {
                        st.push_all(v);
                    } else {
                        st.opaque(c);
                    }
                }
                0x74 => {
                    if visarga_colon && space_at(i as isize - 1) && space_at(i as isize + 1) {
                        st.opaque(0x3A);
                    } else {
                        handled = false;
                    }
                }
                _ => handled = false,
            }
            if handled {
                i += 1;
                continue;
            }
        }

        if fl & F_DIGITSYM != 0 {
            let mut a = i as isize - 1;
            if c == 0xD7 {
                while a >= 0 && s[a as usize] == 32 {
                    a -= 1;
                }
            }
            if a >= 0 && is_digit_code(s[a as usize]) && !kept(a as usize) {
                st.opaque(c);
                i += 1;
                continue;
            }
            if c == 0xD7 && !st.last_is_bangla() {
                st.opaque(c);
                i += 1;
                continue;
            }
        }
        if fl & F_SECOND != 0 {
            let ok =
                st.last_is_cons_or_has() || st.last == C_ZWJ || (c == 0xA8 && (vowel_letter_code(st.last) || matches!(st.last, C_U | C_UU | C_RI)));
            if !ok {
                st.opaque(c);
                i += 1;
                continue;
            }
            if c == 0x2212 {
                st.push_all(&[C_HAS, CU_LA]);
                i += 1;
                continue;
            }
        } else if fl & F_FIRST != 0 {
            let nf = if nx >= 0 && (nx as usize) < TAB_SIZE { flags[nx as usize] } else { 0 };
            let ok = if c == 0x2022 { nf & F_CONSSTART != 0 } else { nf & F_LETTERSTART != 0 };
            if !ok {
                st.opaque(c);
                i += 1;
                continue;
            }
        }

        if let Some(v) = b2u(c) {
            st.push_all(v);
            i += 1;
            continue;
        }

        // Not a Bijoy code: copy verbatim.
        if (0xD800..=0xDBFF).contains(&c) && i + 1 < n {
            let lo = s[i + 1];
            if (0xDC00..=0xDFFF).contains(&lo) {
                st.opaque(c);
                st.opaque(lo);
                if let Some(unk) = unknown.as_deref_mut() {
                    unk.push(c);
                    unk.push(lo);
                }
                i += 2;
                continue;
            }
        }
        st.opaque(c);
        if let Some(unk) = unknown.as_deref_mut()
            && c > 0x7E
            && !is_space_code(c)
            && !is_bangla_char(c)
            && c != C_ZWJ
            && c != C_ZWNJ
        {
            unk.push(c);
        }
        i += 1;
    }
    st
}

fn emit_cluster(a: &[u16], f: &[u8], mut j: usize, out: &mut Vec<u16>, nfc: bool) -> usize {
    let put = |out: &mut Vec<u16>, c: u16| {
        if nfc && matches!(c, 0x09DC | 0x09DD | 0x09DF) {
            let base = if c == 0x09DC {
                0x09A1
            } else if c == 0x09DD {
                0x09A2
            } else {
                0x09AF
            };
            out.push(base);
            out.push(C_NUKTA);
        } else {
            out.push(c);
        }
    };
    put(out, a[j]);
    j += 1;
    loop {
        if !(j < a.len() && f[j] == 0) {
            break;
        }
        let x = a[j];
        if x == C_NUKTA {
            put(out, x);
            j += 1;
            continue;
        }
        if x == C_HAS {
            if j + 1 < a.len() && f[j + 1] == 0 && cons_code(a[j + 1]) {
                put(out, x);
                put(out, a[j + 1]);
                j += 2;
                continue;
            }
            if j + 2 < a.len() && f[j + 1] == 0 && a[j + 1] == C_ZWNJ && f[j + 2] == 0 && cons_code(a[j + 2]) {
                put(out, x);
                put(out, C_ZWNJ);
                put(out, a[j + 2]);
                j += 3;
                continue;
            }
            break;
        }
        if x == C_ZWJ && j + 2 < a.len() && f[j + 1] == 0 && a[j + 1] == C_HAS && f[j + 2] == 0 && cons_code(a[j + 2]) {
            put(out, x);
            put(out, C_HAS);
            put(out, a[j + 2]);
            j += 3;
            continue;
        }
        break;
    }
    j
}

fn reorder(a: &[u16], f: &[u8], nfc: bool) -> String {
    let n = a.len();
    let mut out: Vec<u16> = Vec::new();
    let mut last_cluster_start: isize = -1;
    let put = |out: &mut Vec<u16>, c: u16| {
        if nfc && matches!(c, 0x09DC | 0x09DD | 0x09DF) {
            out.push(if c == 0x09DC {
                0x09A1
            } else if c == 0x09DD {
                0x09A2
            } else {
                0x09AF
            });
            out.push(C_NUKTA);
        } else {
            out.push(c);
        }
    };
    let live = |j: usize| j < n && f[j] == 0;
    let is_cons_at = |j: usize| live(j) && cons_code(a[j]);
    let mut i = 0usize;
    while i < n {
        let ch = a[i];
        if f[i] == 1 {
            put(&mut out, ch);
            last_cluster_start = -1;
            i += 1;
            continue;
        }
        if ch == C_REF {
            if last_cluster_start >= 0 {
                let pos = last_cluster_start as usize;
                out.insert(pos, C_HAS);
                out.insert(pos, C_RA);
                last_cluster_start = -1;
            } else {
                put(&mut out, C_RA);
                put(&mut out, C_HAS);
            }
            i += 1;
            continue;
        }
        if pre_kar_code(ch) {
            let mut j = i + 1;
            let mut chandra = false;
            while live(j) && a[j] == C_CHANDRA {
                chandra = true;
                j += 1;
            }
            if !is_cons_at(j) {
                put(&mut out, ch);
                if chandra {
                    put(&mut out, C_CHANDRA);
                }
                last_cluster_start = -1;
                i = j;
                continue;
            }
            let start = out.len();
            j = emit_cluster(a, f, j, &mut out, nfc);
            let mut has_ref = false;
            while live(j) && (a[j] == C_REF || a[j] == C_CHANDRA) {
                if a[j] == C_REF {
                    has_ref = true;
                } else {
                    chandra = true;
                }
                j += 1;
            }
            let mut kar = ch;
            if has_ref {
                while live(j) && a[j] == C_HAS && is_cons_at(j + 1) {
                    put(&mut out, C_HAS);
                    put(&mut out, a[j + 1]);
                    j += 2;
                }
            }
            if ch == C_E && live(j) && a[j] == C_AA {
                kar = 0x09CB;
                j += 1;
            } else if ch == C_E && live(j) && a[j] == C_AU {
                kar = 0x09CC;
                j += 1;
            }
            put(&mut out, kar);
            if live(j) && a[j] == C_CHANDRA {
                chandra = true;
                j += 1;
            }
            if chandra {
                put(&mut out, C_CHANDRA);
            }
            if has_ref {
                out.insert(start, C_HAS);
                out.insert(start, C_RA);
                last_cluster_start = -1;
            } else {
                last_cluster_start = start as isize;
            }
            i = j;
            continue;
        }
        if cons_code(ch) {
            let start = out.len();
            i = emit_cluster(a, f, i, &mut out, nfc);
            last_cluster_start = start as isize;
            continue;
        }
        if ch == C_CHANDRA && live(i + 1) && post_kar_code(a[i + 1]) {
            put(&mut out, a[i + 1]);
            put(&mut out, C_CHANDRA);
            i += 2;
            continue;
        }
        if matches!(ch, C_U | C_UU | C_RI) && last_cluster_start >= 0 && live(i + 1) && a[i + 1] == C_HAS && is_cons_at(i + 2) {
            let mut j = i + 1;
            while live(j) && a[j] == C_HAS && is_cons_at(j + 1) {
                put(&mut out, C_HAS);
                put(&mut out, a[j + 1]);
                j += 2;
            }
            put(&mut out, ch);
            i = j;
            continue;
        }
        put(&mut out, ch);
        if !(post_kar_code(ch) || ch == 0x0982 || ch == 0x0983 || ch == C_CHANDRA || ch == C_HAS || ch == C_ZWNJ) {
            last_cluster_start = -1;
        }
        i += 1;
    }
    text_of(&out)
}

fn decode_bijoy(src: &[u16], keep: Option<&[bool]>, unknown: Option<&mut Vec<u16>>, nfc: bool, visarga_colon: bool) -> Vec<u16> {
    if src.is_empty() {
        return Vec::new();
    }
    let s = fold_input(src);
    let st = map_bijoy(&s, keep, unknown, visarga_colon);
    let out = reorder(&st.a, &st.o, nfc);
    out.encode_utf16().collect()
}

// ---------------------------------------------------------------------------
// English-word detection for keepEnglish
// ---------------------------------------------------------------------------

static EN_SET: LazyLock<HashSet<&'static str>> = LazyLock::new(|| T::EN_WORDS.iter().copied().collect());
static ACRONYM_SET: LazyLock<HashSet<&'static str>> = LazyLock::new(|| T::ACRONYMS.iter().copied().collect());
static BANGLA_FIRST_SET: LazyLock<HashSet<&'static str>> = LazyLock::new(|| T::BANGLA_FIRST.iter().copied().collect());
static BANGLA_ALPHA: LazyLock<Vec<char>> = LazyLock::new(|| T::BN_ALPHABET.chars().collect());

const LEAD_PUNCT: &str = "([{<\"'ÒÔ“‘«";
const TRAIL_PUNCT: &str = ")]}>\"'.,;:!?ÓÕ”’|»";
const WHOLE_TRAIL: &str = "|.,;:!?)]}\"'ÓÕ”’";
const BIJOY_ASCII_SPECIALS: &str = "`_|&^~$\\";

fn has_unit(set: &str, c: u16) -> bool {
    set.chars().any(|ch| ch as u32 == u32::from(c))
}

fn has_non_ascii(s: &[u16]) -> bool {
    s.iter().any(|&c| c > 0x7E)
}

fn is_known_acronym(s: &str) -> bool {
    ACRONYM_SET.contains(s) || ACRONYM_SET.contains(s.to_ascii_uppercase().as_str())
}

fn is_bangla_first(s: &str) -> bool {
    BANGLA_FIRST_SET.contains(s)
}

fn is_english_word_form(lower: &str) -> bool {
    let mut w = lower;
    if let Some(stem) = w.strip_suffix("'s").or_else(|| w.strip_suffix("’s")) {
        w = stem;
    }
    let w: String = w.chars().filter(|c| *c != '\'' && *c != '’').collect();
    if w.chars().count() < 2 {
        return w == "a" || w == "i";
    }
    let st = &*EN_SET;
    if st.contains(w.as_str()) {
        return true;
    }
    if let Some(pos) = w.find('-')
        && pos > 0
    {
        return w.split('-').all(|p| !p.is_empty() && (st.contains(p) || is_english_word_form(p)));
    }
    let try_base = |b: &str| b.chars().count() >= 2 && (st.contains(b) || st.contains(format!("{b}e").as_str()));
    let undouble = |b: &str| -> String {
        let chars: Vec<char> = b.chars().collect();
        if chars.len() >= 3 && chars[chars.len() - 1] == chars[chars.len() - 2] { chars[..chars.len() - 1].iter().collect() } else { b.to_string() }
    };
    let ends = |suffix: &str| w.ends_with(suffix);
    let trim_end_chars = |n: usize| -> String { w.chars().take(w.chars().count() - n).collect() };
    if ends("ies") && try_base(&format!("{}y", trim_end_chars(3))) {
        return true;
    }
    if ends("ied") && try_base(&format!("{}y", trim_end_chars(3))) {
        return true;
    }
    if ends("es") && try_base(&trim_end_chars(2)) {
        return true;
    }
    if ends("s") && !ends("ss") && st.contains(trim_end_chars(1).as_str()) {
        return true;
    }
    if ends("ed") {
        let b = trim_end_chars(2);
        if try_base(&b) || st.contains(undouble(&b).as_str()) {
            return true;
        }
    }
    if ends("ing") {
        let b = trim_end_chars(3);
        if try_base(&b) || st.contains(undouble(&b).as_str()) {
            return true;
        }
    }
    if ends("ers") || ends("er") {
        let b = if ends("ers") { trim_end_chars(3) } else { trim_end_chars(2) };
        if try_base(&b) || st.contains(undouble(&b).as_str()) {
            return true;
        }
    }
    if ends("est") {
        let b = trim_end_chars(3);
        if try_base(&b) || st.contains(undouble(&b).as_str()) {
            return true;
        }
    }
    if ends("ily") && st.contains(format!("{}y", trim_end_chars(3)).as_str()) {
        return true;
    }
    if ends("ly") && try_base(&trim_end_chars(2)) {
        return true;
    }
    if ends("ment") && try_base(&trim_end_chars(4)) {
        return true;
    }
    if ends("ness") && try_base(&trim_end_chars(4)) {
        return true;
    }
    false
}

fn bangla_word_plausible(uni: &str) -> bool {
    let alpha = &*BANGLA_ALPHA;
    let n = alpha.len();
    let has = |bit: usize| -> bool { T::BN_PAIRS.get(bit >> 3).is_some_and(|b| b & (1 << (bit & 7)) != 0) };
    let mut prev = 0usize;
    let mut any = false;
    for ch in uni.chars() {
        let Some(k) = alpha.iter().position(|&a| a == ch) else {
            if any && !has(prev * n + 1) {
                return false;
            }
            prev = 0;
            any = false;
            continue;
        };
        if k < 2 {
            if any && !has(prev * n + 1) {
                return false;
            }
            prev = 0;
            any = false;
            continue;
        }
        if !has(prev * n + k) {
            return false;
        }
        prev = k;
        any = true;
    }
    if any && !has(prev * n + 1) {
        return false;
    }
    true
}

fn bijoy_token_plausible(core: &str) -> bool {
    let uni = bijoy_to_unicode_with(core, ToUnicodeOptions { precomposed: true, ..ToUnicodeOptions::default() }).text;
    bangla_word_plausible(&uni)
}

fn ascii_lower(s: &str) -> String {
    s.chars().map(|c| if c.is_ascii_uppercase() { c.to_ascii_lowercase() } else { c }).collect()
}

fn ascii_upper(s: &str) -> String {
    s.chars().map(|c| if c.is_ascii_lowercase() { c.to_ascii_uppercase() } else { c }).collect()
}

fn fullmatch_url(s: &str) -> bool {
    let lower = ascii_lower(s);
    for prefix in ["http://", "https://", "ftp://", "www."] {
        if let Some(rest) = lower.strip_prefix(prefix) {
            return !rest.is_empty() && !rest.chars().any(char::is_whitespace);
        }
    }
    false
}

fn fullmatch_email(s: &str) -> bool {
    let Some((local, domain)) = s.split_once('@') else { return false };
    if local.is_empty() || domain.contains('@') {
        return false;
    }
    if !local.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '%' | '+' | '-')) {
        return false;
    }
    let labels: Vec<&str> = domain.split('.').collect();
    if labels.len() < 2 {
        return false;
    }
    for (i, label) in labels.iter().enumerate() {
        if label.is_empty() {
            return false;
        }
        if i + 1 == labels.len() {
            if label.len() < 2 || !label.chars().all(|c| c.is_ascii_alphabetic()) {
                return false;
            }
        } else if !label.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
            return false;
        }
    }
    true
}

fn fullmatch_file(s: &str) -> bool {
    const EXTS: &[&str] = &[
        "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "csv", "rtf", "odt", "ods", "odp", "jpg", "jpeg", "jpe", "png", "gif", "bmp",
        "webp", "tif", "tiff", "svg", "heic", "zip", "rar", "7z", "html", "htm", "css", "js", "ts", "json", "xml", "md", "mp3", "mp4", "wav", "avi",
        "mkv", "mov", "exe", "apk", "msi", "epub", "psd", "ai", "eps",
    ];
    let first = s.chars().next().unwrap_or('\0');
    if !first.is_ascii_alphanumeric() {
        return false;
    }
    let Some((name, ext)) = s.rsplit_once('.') else { return false };
    if !name.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '.')) {
        return false;
    }
    EXTS.contains(&ascii_lower(ext).as_str())
}

fn fullmatch_number(s: &str) -> bool {
    let body = s.strip_suffix('%').unwrap_or(s);
    let mut groups = body.split(['.', ',', ':', '/', '-']);
    let Some(first) = groups.next() else { return false };
    if first.is_empty() || !first.bytes().all(|b| b.is_ascii_digit()) {
        return false;
    }
    groups.all(|g| !g.is_empty() && g.bytes().all(|b| b.is_ascii_digit()))
}

fn fullmatch_ordinal(s: &str) -> bool {
    let digits = s.chars().take_while(|c| c.is_ascii_digit()).count();
    if digits == 0 || digits >= s.chars().count() {
        return false;
    }
    let tail: String = s.chars().skip(digits).collect();
    matches!(ascii_lower(&tail).as_str(), "st" | "nd" | "rd" | "th")
}

fn fullmatch_alnum_code(s: &str) -> bool {
    let letters = s.chars().take_while(|c| c.is_ascii_uppercase()).count();
    if !(1..=6).contains(&letters) {
        return false;
    }
    let rest: String = s.chars().skip(letters).collect();
    let rest = rest.strip_prefix('-').unwrap_or(&rest);
    (1..=6).contains(&rest.chars().count()) && rest.chars().all(|c| c.is_ascii_digit())
}

fn fullmatch_word(s: &str) -> bool {
    let chars: Vec<char> = s.chars().collect();
    match chars.len() {
        0 => false,
        1 => chars[0].is_ascii_alphabetic(),
        _ => {
            chars[0].is_ascii_alphabetic()
                && chars[chars.len() - 1].is_ascii_alphabetic()
                && chars.iter().all(|c| c.is_ascii_alphabetic() || matches!(c, '\'' | '’' | '-'))
        }
    }
}

fn classify_token(core: &[u16], whole: &[u16]) -> char {
    let core_s = text_of(core);
    let whole_s = text_of(whole);
    if whole.len() <= 512 && whole.iter().any(|&c| matches!(char_of(c), '.' | '@' | ':' | '/')) {
        if fullmatch_url(&whole_s) || fullmatch_email(&whole_s) || fullmatch_file(&whole_s) {
            return 'E';
        }
        if fullmatch_url(&core_s) || fullmatch_email(&core_s) || fullmatch_file(&core_s) {
            return 'E';
        }
    }
    if core.len() > 64 || has_non_ascii(core) {
        return 'B';
    }
    if let Some(&c0) = core.first()
        && is_digit_code(c0)
    {
        if fullmatch_number(&core_s) {
            return 'N';
        }
        if fullmatch_ordinal(&core_s) {
            return 'E';
        }
    }
    if core.iter().any(|&c| has_unit(BIJOY_ASCII_SPECIALS, c)) {
        return 'B';
    }
    if fullmatch_alnum_code(&core_s) {
        let letters: String = core_s.chars().filter(|c| *c != '-' && !c.is_ascii_digit()).collect();
        return if is_known_acronym(&letters) || !bijoy_token_plausible(&core_s) { 'E' } else { 'e' };
    }
    if !fullmatch_word(&core_s) {
        return 'B';
    }
    let letters: String = core_s.chars().filter(|c| !matches!(c, '\'' | '’' | '-')).collect();
    if letters.chars().count() == 1 {
        return if letters == "a" || letters == "A" {
            'a'
        } else if letters == "I" {
            'I'
        } else {
            'B'
        };
    }
    if is_bangla_first(&letters) {
        return 'f';
    }
    let lower = ascii_lower(&letters);
    let all_caps = letters == ascii_upper(&letters);
    let capitalised = !all_caps && letters.chars().next().is_some_and(|c| c.is_ascii_uppercase()) && {
        let tail: String = letters.chars().skip(1).collect();
        tail == ascii_lower(&tail)
    };
    let all_lower = letters == lower;
    let in_list = is_english_word_form(&lower);
    if all_caps {
        if in_list || is_known_acronym(&letters) {
            return if bijoy_token_plausible(&letters) { 'e' } else { 'E' };
        }
        if letters.chars().count() >= 3 && !bijoy_token_plausible(&letters) {
            return 'E';
        }
        return 'B';
    }
    if in_list {
        return if bijoy_token_plausible(&letters) { 'e' } else { 'E' };
    }
    if (all_lower || capitalised) && letters.chars().count() >= 3 {
        return 'U';
    }
    'B'
}

#[derive(Clone, Debug)]
struct Tok {
    start: usize,
    end: usize,
    line: usize,
    cls: char,
    english: bool,
    lower_first: bool,
    bare: bool,
}

fn find_english(s: &[u16], kept: &mut Vec<Vec<u16>>) -> Option<Vec<bool>> {
    let mut toks: Vec<Tok> = Vec::new();
    let mut cls_cache: std::collections::HashMap<String, char> = std::collections::HashMap::new();
    let n = s.len();
    let mut line = 0usize;
    let mut i = 0usize;
    while i < n {
        let c = s[i];
        if is_space_code(c) {
            if c == 10 {
                line += 1;
            }
            i += 1;
            continue;
        }
        let mut j = i;
        while j < n && !is_space_code(s[j]) {
            j += 1;
        }
        let mut a = i;
        let mut b = j;
        while a < b && has_unit(LEAD_PUNCT, s[a]) {
            a += 1;
        }
        while b > a && has_unit(TRAIL_PUNCT, s[b - 1]) {
            b -= 1;
        }
        if b > a {
            let core = &s[a..b];
            let mut we = j;
            while we > i && has_unit(WHOLE_TRAIL, s[we - 1]) {
                we -= 1;
            }
            let whole = &s[i..we];
            let core_s = text_of(core);
            let whole_s = text_of(whole);
            let mut cls = if whole == core {
                if let Some(&cached) = cls_cache.get(&core_s) {
                    cached
                } else {
                    let c = classify_token(core, whole);
                    cls_cache.insert(core_s.clone(), c);
                    c
                }
            } else {
                classify_token(core, whole)
            };
            if cls == 'E' && (fullmatch_url(&whole_s) || fullmatch_email(&whole_s)) {
                b = i + whole.len();
                a = i;
            }
            if core.len() > 64 && cls != 'E' {
                cls = 'B';
            }
            toks.push(Tok {
                start: a,
                end: b,
                line,
                cls,
                english: cls == 'E',
                lower_first: core.first().is_some_and(|&x| (97..=122).contains(&x)),
                bare: a == i && b == j,
            });
        } else {
            toks.push(Tok { start: i, end: i, line, cls: 'P', english: false, lower_first: false, bare: false });
        }
        i = j;
    }
    if toks.is_empty() {
        return None;
    }
    let candidate = |t: Option<&Tok>, line0: usize| -> bool { t.is_some_and(|t| t.line == line0 && !matches!(t.cls, 'B' | 'U' | 'P')) };
    let mut plausible_cache: std::collections::HashMap<String, bool> = std::collections::HashMap::new();
    for k in 0..toks.len() {
        if toks[k].cls != 'U' {
            continue;
        }
        let mut p = k;
        while p > 0 {
            p -= 1;
            if toks[p].cls != 'P' {
                break;
            }
        }
        let prev = if p < k && toks[p].cls != 'P' {
            Some(p)
        } else if p == k {
            None
        } else {
            None
        };
        let mut q = k + 1;
        while q < toks.len() && toks[q].cls == 'P' {
            q += 1;
        }
        let nxt = if q < toks.len() { Some(q) } else { None };
        let line = toks[k].line;
        let ok = candidate(prev.and_then(|p| toks.get(p)), line)
            || prev.is_some_and(|p| toks[p].cls == 'u' && toks[p].line == line)
            || candidate(nxt.and_then(|q| toks.get(q)), line);
        if ok {
            let w: String = text_of(&s[toks[k].start..toks[k].end]).chars().filter(|c| !matches!(c, '\'' | '’' | '-')).collect();
            let pl = *plausible_cache.entry(w).or_insert_with_key(|w| bijoy_token_plausible(w));
            toks[k].cls = if pl { 'B' } else { 'u' };
        } else {
            toks[k].cls = 'B';
        }
    }
    for k in 1..toks.len() {
        let t = &toks[k];
        let pv = &toks[k - 1];
        if t.cls == 'f' && pv.cls == 'N' && pv.bare && pv.line == t.line {
            let text = text_of(&s[t.start..t.end]);
            if matches!(text.as_str(), "GB" | "KB" | "MB" | "gb" | "kb" | "mb") {
                toks[k].cls = 'E';
            }
        }
    }
    let mut k0 = 0usize;
    while k0 < toks.len() {
        let t0 = &toks[k0];
        if matches!(t0.cls, 'B' | 'P') {
            k0 += 1;
            continue;
        }
        let mut run: Vec<usize> = Vec::new();
        let mut k = k0;
        let line0 = t0.line;
        while k < toks.len() && toks[k].line == line0 && toks[k].cls != 'B' {
            if toks[k].cls != 'P' {
                run.push(k);
            }
            k += 1;
        }
        let mut left_b = false;
        let mut m = k0;
        while m > 0 {
            m -= 1;
            if toks[m].line != line0 {
                break;
            }
            if toks[m].cls == 'P' {
                continue;
            }
            left_b = toks[m].cls == 'B';
            break;
        }
        let right_b = k < toks.len() && toks[k].line == line0 && toks[k].cls == 'B';
        let sure = run.iter().filter(|&&idx| toks[idx].cls == 'E').count();
        if sure > 0 {
            let last = run.len().saturating_sub(1);
            for (m, &idx) in run.iter().enumerate() {
                let left_ok = m > 0 || (!left_b && sure >= 2);
                let right_ok = m < last || (!right_b && sure >= 2);
                match toks[idx].cls {
                    'E' | 'e' => toks[idx].english = true,
                    'N' => toks[idx].english = run.len() > 1,
                    'f' | 'u' => toks[idx].english = left_ok && right_ok,
                    'a' => toks[idx].english = m < last,
                    'I' => {
                        toks[idx].english = left_ok && m < last && run.get(m + 1).is_some_and(|&next| toks[next].lower_first);
                    }
                    _ => {}
                }
            }
        }
        k0 = k;
    }
    let mut mask: Option<Vec<bool>> = None;
    let mut seen: HashSet<String> = HashSet::new();
    for t in &toks {
        if !t.english || t.end <= t.start {
            continue;
        }
        let mask = mask.get_or_insert_with(|| vec![false; n]);
        for slot in mask.iter_mut().take(t.end).skip(t.start) {
            *slot = true;
        }
        let w = text_of(&s[t.start..t.end]);
        if t.cls != 'N' && seen.insert(w.clone()) && kept.len() < 1000 {
            kept.push(s[t.start..t.end].to_vec());
        }
    }
    mask
}

// ---------------------------------------------------------------------------
// Unicode -> Bijoy
// ---------------------------------------------------------------------------

const C_II: char = '\u{09C0}';
const C_I_KAR: char = '\u{09BF}';
const C_AI: char = '\u{09C8}';
const C_O_KAR: char = '\u{09CB}';
const C_AU_KAR: char = '\u{09CC}';
const C_KHANDA: char = '\u{09CE}';
const B_W: char = 'w';
const B_E_START: char = '\u{2020}';
const B_E_MID: char = '\u{2021}';
const B_AI_START: char = '\u{02C6}';
const B_AI_MID: char = '\u{2030}';

#[derive(Clone, Debug)]
struct Glyph {
    code: String,
    kind: &'static str,
    cons: char,
}

fn u2b_char(c: char) -> u16 {
    u16::try_from(u32::from(c)).unwrap_or(0)
}

fn cons_c(c: char) -> bool {
    u32::from(c) <= 0xFFFF && cons_code(u2b_char(c))
}

fn pre_kar_c(c: char) -> bool {
    u32::from(c) <= 0xFFFF && pre_kar_code(u2b_char(c))
}

fn post_kar_c(c: char) -> bool {
    u32::from(c) <= 0xFFFF && post_kar_code(u2b_char(c))
}

fn kar_code(c: char) -> bool {
    pre_kar_c(c) || post_kar_c(c)
}

fn vowel_letter_c(c: char) -> bool {
    u32::from(c) <= 0xFFFF && vowel_letter_code(u2b_char(c))
}

fn is_bangla_c(c: char) -> bool {
    (0x0980..=0x09FF).contains(&u32::from(c))
}

fn is_space_c(c: char) -> bool {
    u32::from(c) <= 0xFFFF && is_space_code(u2b_char(c))
}

fn lookup_u2b(map: &[(char, &'static str)], c: char) -> Option<&'static str> {
    map.binary_search_by_key(&c, |(k, _)| *k).ok().map(|i| map[i].1)
}

fn lookup_str(map: &[(&str, &'static str)], key: &str) -> Option<&'static str> {
    map.binary_search_by_key(&key, |(k, _)| *k).ok().map(|i| map[i].1)
}

fn conj(key: &str, classic: bool) -> Option<&'static str> {
    T::U2B_CONJUNCTS.binary_search_by_key(&key, |(k, _, _)| *k).ok().map(|i| if classic { T::U2B_CONJUNCTS[i].2 } else { T::U2B_CONJUNCTS[i].1 })
}

fn second_half(key: &str, prev: Option<&Glyph>, classic: bool) -> Option<String> {
    let base = lookup_str(T::U2B_SECOND_HALF, key)?;
    let mut key_chars = key.chars();
    let Some(first) = key_chars.next() else { return None };
    if key_chars.next().is_some() {
        return Some(base.into());
    }
    let pc = prev.map(|p| p.code.as_str()).unwrap_or("");
    let half = prev.is_some_and(|p| p.kind == "half");
    match first {
        'ব' => {
            if half {
                return Some("^".into());
            }
            let c = prev.map(|p| p.cons).unwrap_or('\0');
            if prev.is_some_and(|p| p.kind != "full") {
                return Some("¡".into());
            }
            if c != '\0' && "সষমনদণ".contains(c) {
                return Some("^".into());
            }
            if c != '\0' && "ধবহ".contains(c) {
                return Some("Ÿ".into());
            }
            if c != '\0' && "শগপল".contains(c) {
                return Some("¦".into());
            }
            Some("¡".into())
        }
        'ম' => Some(if half { "§" } else { "¥" }.into()),
        'র' => {
            if let Some(prev) = prev
                && prev.kind == "full"
            {
                if pc == "c" || pc == "M" {
                    return Some("Ö".into());
                }
                if pc == "d" {
                    return Some("«".into());
                }
            }
            Some("ª".into())
        }
        'ত' => Some(if half { if classic { "—" } else { "Í" } } else { "—" }.into()),
        'ল' => Some(if classic { "¬" } else { "ø" }.into()),
        _ => Some(base.into()),
    }
}

fn first_half(c: char, nxt: char) -> Option<String> {
    let h = lookup_u2b(T::U2B_FIRST_HALF, c)?;
    match c {
        'ন' => Some(if matches!(nxt, 'ত' | 'থ' | 'ব') { "š" } else { "›" }.into()),
        'দ' => Some(if nxt == 'ভ' { "™" } else { "˜" }.into()),
        _ => Some(h.into()),
    }
}

fn cluster_glyphs(cons: &[char], classic: bool) -> Vec<Glyph> {
    let mut g: Vec<Glyph> = Vec::new();
    let n = cons.len();
    let mut pos = 0usize;
    let mut fresh = true;
    while pos < n {
        if fresh {
            let mut matched = false;
            for k in (2..=4.min(n - pos)).rev() {
                let key: String = cons[pos..pos + k].iter().map(|c| c.to_string()).collect::<Vec<_>>().join("\u{09CD}");
                if let Some(v) = conj(&key, classic) {
                    g.push(Glyph { code: v.into(), kind: "lig", cons: cons[pos + k - 1] });
                    pos += k;
                    matched = true;
                    break;
                }
            }
            if matched {
                fresh = false;
                continue;
            }
            let c = cons[pos];
            let full = lookup_u2b(T::U2B_CONSONANTS, c);
            if pos + 1 < n {
                let nx = cons[pos + 1];
                let mut has_second = T::U2B_SECOND_HALF.iter().any(|(k, _)| k.chars().count() == 1 && k.starts_with(nx));
                if !has_second && pos + 2 < n {
                    let two: String = format!("{nx}\u{09CD}{}", cons[pos + 2]);
                    has_second = lookup_str(T::U2B_SECOND_HALF, &two).is_some();
                }
                if !has_second && let Some(h) = first_half(c, nx) {
                    g.push(Glyph { code: h, kind: "half", cons: c });
                    pos += 1;
                    fresh = true;
                    continue;
                }
            }
            g.push(Glyph { code: full.unwrap_or("undefined").into(), kind: "full", cons: c });
            pos += 1;
            fresh = false;
            continue;
        }
        let prev = g.last().cloned();
        if pos + 1 < n {
            let two: String = format!("{}\u{09CD}{}", cons[pos], cons[pos + 1]);
            if lookup_str(T::U2B_SECOND_HALF, &two).is_some()
                && let Some(v2) = second_half(&two, prev.as_ref(), classic)
            {
                g.push(Glyph { code: v2, kind: "second", cons: cons[pos + 1] });
                pos += 2;
                continue;
            }
        }
        let single: String = cons[pos].to_string();
        if lookup_str(T::U2B_SECOND_HALF, &single).is_some()
            && let Some(v) = second_half(&single, prev.as_ref(), classic)
        {
            g.push(Glyph { code: v, kind: "second", cons: cons[pos] });
            pos += 1;
            continue;
        }
        g.push(Glyph { code: "&".into(), kind: "has", cons: '\0' });
        fresh = true;
    }
    g
}

fn word_start(out: &[char]) -> bool {
    let Some(&c) = out.last() else { return true };
    is_space_c(c) || "([{\"'\u{00D2}\u{00D4}-/".contains(c)
}

fn mod_code(c: char) -> char {
    match c {
        '\u{0982}' => 's',
        '\u{0983}' => 't',
        _ => 'u',
    }
}

fn kar_alone(c: char, word_start: bool) -> String {
    match c {
        'া' => "v".into(),
        'ি' => "w".into(),
        'ী' => "x".into(),
        'ু' => "y".into(),
        'ূ' => "~".into(),
        'ৃ' => "…".into(),
        'ে' => if word_start { "†" } else { "‡" }.into(),
        'ৈ' => if word_start { "ˆ" } else { "‰" }.into(),
        'ো' => "‡v".into(),
        'ৌ' => "‡Š".into(),
        'ৗ' => "Š".into(),
        _ => c.to_string(),
    }
}

fn syllable_string(cons: &[char], has_ref: bool, kar: Option<char>, mods: &str, final_has: bool, classic: bool, ws: bool) -> String {
    let mut g = cluster_glyphs(cons, classic);
    if g.is_empty() {
        return String::new();
    }
    let last = g[g.len() - 1].clone();
    let ends_ya = g.len() > 1 && last.code == "¨";
    let kar_idx = if ends_ya { g.len() - 2 } else { g.len() - 1 };
    let kar_cons = if ends_ya { cons[cons.len() - 2] } else { cons[cons.len() - 1] };
    let mut pre = String::new();
    let mut post = String::new();
    if let Some(kar) = kar {
        match kar {
            'ি' => pre = "w".into(),
            'ে' | 'ো' | 'ৌ' => {
                pre = if ws { "†" } else { "‡" }.into();
                post = if kar == 'ো' {
                    "v"
                } else if kar == 'ৌ' {
                    "Š"
                } else {
                    ""
                }
                .into();
            }
            'ৈ' => pre = if ws { "ˆ" } else { "‰" }.into(),
            'া' => post = "v".into(),
            'ী' => post = "x".into(),
            'ৗ' => post = "Š".into(),
            'ু' => {
                let full = g[kar_idx].kind == "full";
                let code = g[kar_idx].code.clone();
                if full && code == "M" {
                    g[kar_idx].code = "¸".into();
                } else if full && code == "k" {
                    g[kar_idx].code = "ï".into();
                } else if full && code == "n" {
                    g[kar_idx].code = "û".into();
                } else if !ends_ya
                    && kar_cons == 'ত'
                    && g[kar_idx].kind != "full"
                    && (code.ends_with('Í') || code.ends_with('—'))
                    && code.chars().count() <= 2
                {
                    let mut s = code.clone();
                    s.pop();
                    s.push('‘');
                    g[kar_idx].code = s;
                } else if kar_cons == 'র' && code.chars().last().is_some_and(|c| T::RA_GLYPHS.contains(c)) {
                    post = if classic { "“" } else { "æ" }.into();
                } else if matches!(kar_cons, 'ড়' | 'ঢ়') {
                    post = "z".into();
                } else if !ends_ya && cons.len() >= 2 && cons[cons.len() - 2] == 'ষ' && kar_cons == 'ণ' {
                    post = "z".into();
                } else {
                    post = if T::U2B_WIDE_KAR_CONSONANTS.contains(kar_cons) { "y" } else { "z" }.into();
                }
            }
            'ূ' => {
                let last_char = g[kar_idx].code.chars().last().unwrap_or('\0');
                post = if kar_cons == 'র' && T::RA_GLYPHS.contains(last_char) {
                    "ƒ".into()
                } else if classic && !T::U2B_WIDE_KAR_CONSONANTS.contains(kar_cons) {
                    "‚".into()
                } else {
                    "~".into()
                };
            }
            'ৃ' => {
                let full = g[kar_idx].kind == "full";
                if full && g[kar_idx].code == "n" {
                    g[kar_idx].code = "ü".into();
                } else {
                    post = if T::U2B_WIDE_KAR_CONSONANTS.contains(kar_cons) { "„".into() } else { "…".into() };
                }
            }
            _ => post = kar.to_string(),
        }
    }
    let mut body = String::new();
    let below_kar = matches!(kar, Some('ু' | 'ূ' | 'ৃ'));
    for (k, gl) in g.iter().enumerate() {
        if ends_ya && k == g.len() - 1 {
            if below_kar {
                body.push_str(&post);
                post.clear();
            }
            if has_ref {
                body.push('©');
            }
        }
        body.push_str(&gl.code);
    }
    format!("{pre}{body}{post}{}{mods}{}", if has_ref && !ends_ya { "©" } else { "" }, if final_has { "&" } else { "" })
}

fn encode_unicode(src: &str, classic: bool, mut unknown: Option<&mut Vec<char>>) -> String {
    if src.is_empty() {
        return String::new();
    }
    let src_chars: Vec<char> = src.chars().collect();
    let m0 = src_chars.len();
    let mut u: Vec<char> = vec!['\0'; m0 + 4];
    let mut m = 0usize;
    let mut i = 0usize;
    while i < m0 {
        let c = src_chars[i];
        let cu = c as u32;
        if !(0x0980..=0x09FF).contains(&cu) {
            u[m] = c;
            m += 1;
            i += 1;
            continue;
        }
        let nx = src_chars.get(i + 1).copied().unwrap_or('\0');
        if nx == '\u{09BC}' && matches!(c, '\u{09A1}' | '\u{09A2}' | '\u{09AF}') {
            u[m] = match c {
                '\u{09A1}' => '\u{09DC}',
                '\u{09A2}' => '\u{09DD}',
                _ => '\u{09DF}',
            };
            i += 1;
        } else if c == '\u{09C7}' && nx == '\u{09BE}' {
            u[m] = C_O_KAR;
            i += 1;
        } else if c == '\u{09C7}' && nx == '\u{09D7}' {
            u[m] = C_AU_KAR;
            i += 1;
        } else if c == '\u{09A4}' && nx == '\u{09CD}' && src_chars.get(i + 2) == Some(&'\u{200D}') {
            u[m] = C_KHANDA;
            i += 2;
        } else {
            u[m] = c;
        }
        m += 1;
        i += 1;
    }
    let at = |u: &[char], idx: usize| -> char { u.get(idx).copied().unwrap_or('\0') };
    let mut out: Vec<char> = Vec::new();
    let mut i = 0usize;
    while i < m {
        let c = u[i];
        if cons_c(c) {
            let mut has_ref = false;
            if c == '\u{09B0}' && at(&u, i + 1) == '\u{09CD}' {
                if cons_c(at(&u, i + 2)) {
                    has_ref = true;
                    i += 2;
                } else if at(&u, i + 2) == '\u{200D}' && cons_c(at(&u, i + 3)) {
                    has_ref = true;
                    i += 3;
                }
            }
            let mut cons = vec![u[i]];
            i += 1;
            let mut final_has = false;
            loop {
                let a = at(&u, i);
                if a == '\u{09CD}' {
                    let b = at(&u, i + 1);
                    if cons_c(b) {
                        cons.push(b);
                        i += 2;
                        continue;
                    }
                    final_has = true;
                    i += if b == '\u{200C}' || b == '\u{200D}' { 2 } else { 1 };
                    break;
                }
                if a == '\u{200D}' && at(&u, i + 1) == '\u{09CD}' && cons_c(at(&u, i + 2)) {
                    cons.push(at(&u, i + 2));
                    i += 3;
                    continue;
                }
                break;
            }
            let mut kar: Option<char> = None;
            let mut chandra_first = false;
            if !final_has {
                if at(&u, i) == '\u{0981}' && kar_code(at(&u, i + 1)) {
                    kar = Some(at(&u, i + 1));
                    chandra_first = true;
                    i += 2;
                } else if kar_code(at(&u, i)) {
                    kar = Some(at(&u, i));
                    i += 1;
                }
            }
            let mut mods = if chandra_first { "u".to_string() } else { String::new() };
            while matches!(at(&u, i), '\u{0982}' | '\u{0983}' | '\u{0981}') {
                mods.push(mod_code(at(&u, i)));
                i += 1;
            }
            if cons.len() == 1 {
                let c0 = cons[0];
                let mut g = lookup_u2b(T::U2B_CONSONANTS, c0).and_then(|s| s.chars().next()).unwrap_or('?');
                let mut pre: Option<char> = None;
                let mut post: Option<char> = None;
                let mut post2 = String::new();
                if let Some(kar) = kar {
                    match kar {
                        C_I_KAR => pre = Some(B_W),
                        '\u{09C7}' | C_O_KAR | C_AU_KAR => {
                            pre = Some(if word_start(&out) { B_E_START } else { B_E_MID });
                            if kar == C_O_KAR {
                                post = Some('v');
                            } else if kar == C_AU_KAR {
                                post = Some('Š');
                            }
                        }
                        C_AI => pre = Some(if word_start(&out) { B_AI_START } else { B_AI_MID }),
                        '\u{09BE}' => post = Some('v'),
                        C_II => post = Some('x'),
                        '\u{09D7}' => post = Some('Š'),
                        '\u{09C1}' => {
                            if c0 == '\u{0997}' {
                                g = '¸';
                            } else if c0 == '\u{09B6}' {
                                g = 'ï';
                            } else if c0 == '\u{09B9}' {
                                g = 'û';
                            } else if c0 == '\u{09B0}' {
                                post = Some(if classic { '“' } else { 'æ' });
                            } else if matches!(c0, '\u{09DC}' | '\u{09DD}') {
                                post = Some('z');
                            } else {
                                post = Some(if T::U2B_WIDE_KAR_CONSONANTS.contains(c0) { 'y' } else { 'z' });
                            }
                        }
                        '\u{09C2}' => {
                            if c0 == '\u{09B0}' {
                                post = Some('ƒ');
                            } else {
                                post = Some(if classic && !T::U2B_WIDE_KAR_CONSONANTS.contains(c0) { '‚' } else { '~' });
                            }
                        }
                        '\u{09C3}' => {
                            if c0 == '\u{09B9}' {
                                g = 'ü';
                            } else {
                                post = Some(if T::U2B_WIDE_KAR_CONSONANTS.contains(c0) { '„' } else { '…' });
                            }
                        }
                        _ => {
                            post2.push(kar);
                            if let Some(unk) = unknown.as_deref_mut() {
                                unk.push(kar);
                            }
                        }
                    }
                }
                if let Some(p) = pre {
                    out.push(p);
                }
                out.push(g);
                if let Some(p) = post {
                    out.push(p);
                }
                out.extend(post2.chars());
                if has_ref {
                    out.push('©');
                }
                out.extend(mods.chars());
                if final_has {
                    out.push('&');
                }
            } else {
                let ws = word_start(&out);
                let hit = syllable_string(&cons, has_ref, kar, &mods, final_has, classic, ws);
                if kar == Some('\u{09C4}') {
                    if let Some(unk) = unknown.as_deref_mut() {
                        unk.push('ৄ');
                    }
                }
                out.extend(hit.chars());
            }
            continue;
        }
        if vowel_letter_c(c) {
            out.extend(lookup_u2b(T::U2B_VOWELS, c).unwrap_or_else(|| "").chars());
            if lookup_u2b(T::U2B_VOWELS, c).is_none() {
                out.push(c);
            }
            i += 1;
            if at(&u, i) == '\u{09CD}' && cons_c(at(&u, i + 1)) {
                let next = at(&u, i + 1);
                if let Some(v) = second_half(&next.to_string(), None, classic) {
                    out.extend(v.chars());
                    i += 2;
                    if at(&u, i) == '\u{09BE}' {
                        out.push('v');
                        i += 1;
                    }
                }
            }
            continue;
        }
        let sign = lookup_u2b(T::U2B_SIGNS, c);
        if let Some(sign) = sign {
            out.extend(sign.chars());
            i += 1;
            continue;
        }
        if kar_code(c) {
            out.extend(kar_alone(c, word_start(&out)).chars());
            i += 1;
            continue;
        }
        if c == '\u{09CD}' {
            out.push('&');
            i += 1;
            if matches!(at(&u, i), '\u{200C}' | '\u{200D}') {
                i += 1;
            }
            continue;
        }
        if matches!(c, '\u{200D}' | '\u{200C}') {
            let p = if i > 0 { u[i - 1] } else { '\0' };
            let q = at(&u, i + 1);
            if !is_bangla_c(p) && !is_bangla_c(q) {
                out.push(c);
            }
            i += 1;
            continue;
        }
        if c == '\u{09BC}' {
            if let Some(unk) = unknown.as_deref_mut() {
                unk.push('়');
            }
            i += 1;
            continue;
        }
        if (0xD800..=0xDBFF).contains(&(c as u32)) && i + 1 < m {
            out.push(c);
            out.push(u[i + 1]);
            if let Some(unk) = unknown.as_deref_mut() {
                unk.push(c);
                unk.push(u[i + 1]);
            }
            i += 2;
            continue;
        }
        out.push(c);
        if let Some(unk) = unknown.as_deref_mut()
            && (c as u32) > 0x7E
            && !is_space_c(c)
        {
            unk.push(c);
        }
        i += 1;
    }
    out.into_iter().collect()
}
