//! Native Bangla non-embedded font fallback.
//!
//! Legacy Bijoy PDFs name installed fonts such as `SutonnyMJ` without embedding them. On screen,
//! PuthiBook tries the same Bijoy-only fallback stack the Electron app used (never substituting a
//! Unicode Bangla face for an installed Bijoy face). When no installed Bijoy face is available, or
//! for export/print/OCR renders, the bundled Noto Sans Bengali face draws the text after a
//! faithful Bijoy -> Unicode conversion and HarfBuzz shaping. Unicode Bangla non-embedded fonts
//! use the Unicode stack's installed faces directly.

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};

use craft_pdf::interpret::font::FontData;
use craft_pdf::interpret::{ComplexTextShaperFn, ShapedGlyph, ShapedTextQuery, ShapedTextRun};
use skrifa::instance::{LocationRef, Size};
use skrifa::string::StringId;
use skrifa::{FontRef, MetadataProvider as _};

use puthibook_bangla::bijoy::{classify_font_family, fallback_fonts};
use puthibook_bangla::bijoy_convert::{bijoy_pdf_text_to_unicode, decode_pdf_bytes, is_bijoy_font};

const MAX_FONT_BYTES: u64 = 32 << 20;
const MAX_FONT_FILES: usize = 2048;
const MAX_FACES: u32 = 16;

type InstalledFace = (String, FontData, u32);

/// The shaping callback for `RenderConfig::settings`.
pub(crate) fn complex_shaper(allow_installed: bool) -> ComplexTextShaperFn {
    Arc::new(move |query| shape_query(query, allow_installed))
}

fn shape_query(query: &ShapedTextQuery<'_>, allow_installed: bool) -> Option<ShapedTextRun> {
    let name = query.post_script_name.or(query.font_name).or(query.font_family)?;
    let class = classify_font_family(name);
    if !class.bijoy && !is_bijoy_font(name) {
        if !class.bengali {
            return None;
        }
        // Unicode Bangla simple fonts with one-byte WinAnsi text are not reliably recoverable;
        // only their installed face can draw them.
        if !allow_installed {
            return None;
        }
        let (_, bytes, index) = installed_face(name)?;
        return shape_installed_as_bengali(query.text, bytes, index);
    }
    if allow_installed && let Some((_, bytes, index)) = installed_bijoy_face(name) {
        return shape_bijoy_with_installed(query.text, bytes, index);
    }
    shape_with_bundled(query.text)
}

fn shape_bijoy_with_installed(raw: &[u8], font_data: FontData, index: u32) -> Option<ShapedTextRun> {
    let face = FontRef::from_index(font_data.as_ref().as_ref(), index).ok()?;
    let metrics = face.glyph_metrics(Size::unscaled(), LocationRef::default());
    let upem = face.metrics(Size::unscaled(), LocationRef::default()).units_per_em;
    let upem = if upem == 0 { 1000.0 } else { f32::from(upem) };
    let scale = 1000.0 / upem;
    let unicode = bijoy_pdf_text_to_unicode(raw);
    let mut glyphs = Vec::new();
    let mut x = 0.0f32;
    for &byte in raw {
        let ch = decode_pdf_bytes(&[byte]).chars().next().unwrap_or('?');
        let gid = face.charmap().map(ch).unwrap_or(skrifa::GlyphId::NOTDEF);
        let advance = metrics.advance_width(gid).unwrap_or(0.0) * scale;
        glyphs.push(ShapedGlyph {
            glyph_id: gid.to_u32(),
            x_offset: x,
            y_offset: 0.0,
            unicode: if glyphs.is_empty() && !unicode.is_empty() { Some(unicode.clone()) } else { None },
        });
        x += advance;
    }
    if glyphs.is_empty() {
        return None;
    }
    Some(ShapedTextRun { font_data, font_index: index, glyphs, advance: x })
}

fn shape_installed_as_bengali(raw: &[u8], font_data: FontData, index: u32) -> Option<ShapedTextRun> {
    let face = FontRef::from_index(font_data.as_ref().as_ref(), index).ok()?;
    let metrics = face.glyph_metrics(Size::unscaled(), LocationRef::default());
    let upem = face.metrics(Size::unscaled(), LocationRef::default()).units_per_em;
    let upem = if upem == 0 { 1000.0 } else { f32::from(upem) };
    let scale = 1000.0 / upem;
    let text = decode_pdf_bytes(raw);
    let mut glyphs = Vec::new();
    let mut x = 0.0f32;
    for ch in text.chars() {
        let gid = face.charmap().map(ch).unwrap_or(skrifa::GlyphId::NOTDEF);
        let advance = metrics.advance_width(gid).unwrap_or(0.0) * scale;
        glyphs.push(ShapedGlyph { glyph_id: gid.to_u32(), x_offset: x, y_offset: 0.0, unicode: Some(ch.to_string()) });
        x += advance;
    }
    if glyphs.is_empty() {
        return None;
    }
    Some(ShapedTextRun { font_data, font_index: index, glyphs, advance: x })
}

/// Convert legacy Bijoy PDF bytes to Unicode and shape with the bundled Noto Sans Bengali face.
fn shape_with_bundled(raw: &[u8]) -> Option<ShapedTextRun> {
    let text = bijoy_pdf_text_to_unicode(raw);
    if text.is_empty() {
        return None;
    }
    let clusters = pdfcraft_fonts::shape_bengali(&text).ok()?;
    let face = pdfcraft_fonts::document_bengali_font()?;
    let mut glyphs = Vec::new();
    let mut x = 0.0f64;
    for cluster in clusters {
        for (i, (id, [gx, gy])) in cluster.glyphs.into_iter().enumerate() {
            glyphs.push(ShapedGlyph {
                glyph_id: id,
                x_offset: ((x + gx) * 1000.0) as f32,
                y_offset: (gy * 1000.0) as f32,
                unicode: if i == 0 { Some(cluster.text.clone()) } else { None },
            });
        }
        x += cluster.advance;
    }
    if glyphs.is_empty() {
        return None;
    }
    let data: FontData = Arc::new(face.bytes);
    Some(ShapedTextRun { font_data: data, font_index: 0, glyphs, advance: (x * 1000.0) as f32 })
}

/// Pick an installed family from the selected Bijoy family's fallback stack. The generic tail
/// (`Segoe UI`, `Arial`, `sans-serif`) is skipped: a Latin generic is not a Bangla substitute.
fn installed_bijoy_face(selected: &str) -> Option<InstalledFace> {
    installed_for(selected)
}

fn installed_face(selected: &str) -> Option<InstalledFace> {
    installed_for(selected)
}

fn installed_for(selected: &str) -> Option<InstalledFace> {
    if std::env::var_os("PUTHIBOOK_SYSTEM_FONTS").is_some_and(|v| v == "0") {
        return None;
    }
    let faces = installed_faces();
    for family in fallback_fonts(selected) {
        let class = classify_font_family(family);
        if !class.bijoy && !class.bengali {
            continue;
        }
        if let Some((_, data, index)) = faces.iter().find(|(name, ..)| name.eq_ignore_ascii_case(family)) {
            return Some((family.to_string(), data.clone(), *index));
        }
    }
    None
}

fn installed_faces() -> &'static Vec<InstalledFace> {
    static FACES: OnceLock<Vec<InstalledFace>> = OnceLock::new();
    FACES.get_or_init(|| {
        let bytes_cache: Mutex<std::collections::HashMap<PathBuf, Option<FontData>>> = Mutex::new(std::collections::HashMap::new());
        let mut out = Vec::new();
        for path in installed_font_paths().into_iter().take(MAX_FONT_FILES) {
            let Some(bytes) = (|| {
                let mut cache = bytes_cache.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
                cache.entry(path.clone()).or_insert_with(|| read_bounded(&path).map(|v| Arc::new(v.into_boxed_slice()) as FontData)).clone()
            })() else {
                continue;
            };
            for index in 0..MAX_FACES {
                let Ok(face) = FontRef::from_index(bytes.as_ref().as_ref(), index) else { break };
                let mut families: Vec<String> = face.localized_strings(StringId::FAMILY_NAME).map(|s| s.chars().collect()).collect();
                families.sort();
                families.dedup();
                for family in families {
                    if family.trim().is_empty() {
                        continue;
                    }
                    out.push((family, bytes.clone(), index));
                }
            }
        }
        out
    })
}

fn read_bounded(path: &Path) -> Option<Vec<u8>> {
    let meta = std::fs::metadata(path).ok()?;
    if !meta.is_file() || meta.len() > MAX_FONT_BYTES {
        return None;
    }
    std::fs::read(path).ok().filter(|b| b.len() as u64 <= MAX_FONT_BYTES)
}

fn installed_font_paths() -> Vec<PathBuf> {
    let mut dirs: Vec<PathBuf> = Vec::new();
    if cfg!(windows) {
        let win = std::env::var_os("WINDIR").or_else(|| std::env::var_os("SystemRoot")).map_or_else(|| PathBuf::from(r"C:\Windows"), PathBuf::from);
        dirs.push(win.join("Fonts"));
        if let Some(local) = std::env::var_os("LOCALAPPDATA") {
            dirs.push(PathBuf::from(local).join(r"Microsoft\Windows\Fonts"));
        }
    } else if cfg!(target_os = "macos") {
        dirs.push(PathBuf::from("/System/Library/Fonts"));
        dirs.push(PathBuf::from("/Library/Fonts"));
        if let Some(home) = std::env::var_os("HOME") {
            dirs.push(PathBuf::from(home).join("Library/Fonts"));
        }
    } else {
        dirs.push(PathBuf::from("/usr/share/fonts"));
        dirs.push(PathBuf::from("/usr/local/share/fonts"));
        if let Some(home) = std::env::var_os("HOME") {
            let home = PathBuf::from(home);
            dirs.push(home.join(".local/share/fonts"));
            dirs.push(home.join(".fonts"));
        }
    }
    let mut paths = Vec::new();
    let mut stack = dirs;
    while let Some(dir) = stack.pop() {
        let Ok(entries) = std::fs::read_dir(&dir) else { continue };
        for entry in entries.flatten().take(MAX_FONT_FILES) {
            let path = entry.path();
            let Ok(meta) = std::fs::symlink_metadata(&path) else { continue };
            if meta.file_type().is_symlink() {
                continue;
            }
            if meta.is_dir() {
                if stack.len() < 32 {
                    stack.push(path);
                }
            } else if meta.is_file() {
                let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("");
                if ext.eq_ignore_ascii_case("ttf") || ext.eq_ignore_ascii_case("otf") || ext.eq_ignore_ascii_case("ttc") {
                    paths.push(path);
                }
            }
        }
    }
    paths.sort();
    paths
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bundled_fallback_converts_and_shapes_bijoy() {
        let run = shape_with_bundled(b"Avgvi \x86mvbvi evsjv").expect("bundled Bengali shaping");
        assert!(run.glyphs.len() >= 8);
        assert!(run.advance > 0.0);
        let text: String = run.glyphs.iter().filter_map(|g| g.unicode.as_deref()).collect();
        assert_eq!(text, "আমার সোনার বাংলা");
        assert_eq!(run.font_index, 0);
    }

    fn legacy_bijoy_pdf() -> Vec<u8> {
        let content = "BT /F1 28 Tf 20 40 Td (Avgvi \\206mvbvi evsjv) Tj ET";
        let pdf = format!(
            "%PDF-1.7\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 240 100] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n4 0 obj << /Length {} >> stream\n{content}\nendstream endobj\n5 0 obj << /Type /Font /Subtype /TrueType /BaseFont /SutonnyMJ /FirstChar 0 /LastChar 255 /FontDescriptor 6 0 R >> endobj\n6 0 obj << /Type /FontDescriptor /FontName /SutonnyMJ /Flags 32 /FontBBox [0 -200 1000 800] /ItalicAngle 0 /Ascent 800 /Descent -200 /CapHeight 700 /StemV 80 >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF",
            content.len()
        );
        pdf.into_bytes()
    }

    #[test]
    fn non_embedded_bijoy_renders_and_extracts_unicode() {
        use crate::{PageRenderer, RenderConfig, RenderRequest, RequestKind};
        let mut renderer = PageRenderer::new(Arc::new(legacy_bijoy_pdf()), RenderConfig::default());
        let page = renderer.render(RenderRequest { page: 0, kind: RequestKind::Pixels, tile: None, scale: 1.0, tag: 0, ..Default::default() });
        assert!(page.error.is_none(), "{:?}", page.error);
        let dark = page.rgba.as_chunks::<4>().0.iter().filter(|p| p[0] < 128).count();
        assert!(dark > 250, "legacy Bijoy text drew only {dark} dark pixels");
        let mut text_renderer = PageRenderer::new(Arc::new(legacy_bijoy_pdf()), RenderConfig::default());
        let page = text_renderer.render(RenderRequest { page: 0, kind: RequestKind::Text, tile: None, scale: 1.0, tag: 0, ..Default::default() });
        assert!(page.error.is_none(), "{:?}", page.error);
        let text: String = page.text.expect("text layer").glyphs.iter().map(|g| g.text.as_str()).collect();
        assert!(text.contains("আমার"), "extracted legacy Bijoy text is {text:?}");
    }

    #[test]
    fn unrelated_fonts_are_not_shaped() {
        let query = ShapedTextQuery { post_script_name: Some("ABCDEF+Helvetica"), font_name: None, font_family: None, text: b"Hello" };
        assert!(shape_query(&query, true).is_none());
        let query = ShapedTextQuery { post_script_name: Some("SutonnyMJ"), font_name: None, font_family: None, text: b"" };
        // Empty text returns no run rather than an empty/zero-advance one.
        assert!(shape_query(&query, false).is_none());
    }
}
