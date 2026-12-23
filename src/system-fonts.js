// Installed-font enumeration for Windows.
//
// Reads the per-machine Fonts folder (%WINDIR%\Fonts) and the per-user
// Fonts folder (%LOCALAPPDATA%\Microsoft\Windows\Fonts), parses each
// TTF/OTF/TTC with fontkit, and returns de-duplicated font families
// classified for the editor UI:
//   - bijoy:   legacy Bijoy Bangla fonts (SutonnyMJ, TonnyBanglaMJ, ...)
//              whose glyphs are NOT Unicode — they need their own
//              fallback stack so Unicode fonts don't substitute glyphs.
//   - bengali: Bangla Unicode families (Nirmala UI, Noto Sans Bengali,
//              Kalpurush, SolaimanLipi, ...).
//
// Pure helpers (classifyFontFamily, dedupeFonts) are exported for
// tests; the filesystem/fontkit parts accept injected deps.

const FONT_FILE_RE = /\.(ttf|otf|ttc)$/i;

const BIJOY_PATTERNS = [
  /MJ$/i,
  /OMJ$/i,
  /Sutonny/i,
  /TonnyBangla/i,
  /Bijoy/i,
  /Boron/i,
  /Anonno/i,
];

const BENGALI_PATTERNS = [
  /nirmala/i,
  /vrinda/i,
  /bengali/i,
  /bangla/i,
  /kalpurush/i,
  /solaimanlipi/i,
  /siyam\s*rupali/i,
  /hind\s*siliguri/i,
  /baloo\s*da/i,
  /noyon/i,
  /shanto/i,
];

function classifyFontFamily(family) {
  const name = String(family || "").trim();
  if (!name) return { bijoy: false, bengali: false };
  return {
    bijoy: BIJOY_PATTERNS.some((re) => re.test(name)),
    bengali: BENGALI_PATTERNS.some((re) => re.test(name)),
  };
}

/** De-duplicates by family (case-insensitive), merging style lists. */
function dedupeFonts(entries) {
  const byKey = new Map();
  for (const entry of entries || []) {
    const family = entry && String(entry.family || "").trim();
    if (!family) continue;
    const key = family.toLowerCase();
    const existing = byKey.get(key);
    if (existing) {
      for (const style of entry.styles || []) {
        if (!existing.styles.includes(style)) existing.styles.push(style);
      }
    } else {
      byKey.set(key, {
        family,
        styles: [...(entry.styles || [])],
        ...classifyFontFamily(family),
      });
    }
  }
  return [...byKey.values()].sort((a, b) => a.family.localeCompare(b.family));
}

function defaultFontDirs(env = process.env, platform = process.platform) {
  if (platform !== "win32") return [];
  const dirs = [];
  if (env.WINDIR) dirs.push(`${env.WINDIR}\\Fonts`);
  else dirs.push("C:\\Windows\\Fonts");
  if (env.LOCALAPPDATA) dirs.push(`${env.LOCALAPPDATA}\\Microsoft\\Windows\\Fonts`);
  return dirs;
}

/**
 * Enumerates installed fonts. `deps` (readdirSync, openFont) are
 * injectable for tests; defaults use fs + fontkit.
 */
function listSystemFonts({ dirs, readdirSync, openFont } = {}) {
  const readDir =
    readdirSync || ((dir) => require("fs").readdirSync(dir, { withFileTypes: true }));
  const open =
    openFont ||
    ((file) => {
      const fontkit = require("fontkit");
      return fontkit.openSync(file);
    });
  const searchDirs = dirs && dirs.length ? dirs : defaultFontDirs();
  const entries = [];
  for (const dir of searchDirs) {
    let items;
    try {
      items = readDir(dir);
    } catch (_) {
      continue; // folder missing/unreadable is not fatal
    }
    for (const item of items) {
      const name = typeof item === "string" ? item : item.name;
      if (!FONT_FILE_RE.test(name)) continue;
      if (item && typeof item === "object" && item.isFile && !item.isFile()) continue;
      let parsed;
      try {
        parsed = open(`${dir}\\${name}`);
      } catch (_) {
        continue; // corrupt/unsupported font file: skip, don't fail the list
      }
      // TTC collections expose .fonts[]; single fonts expose familyName.
      const faces = Array.isArray(parsed.fonts) ? parsed.fonts : [parsed];
      for (const face of faces) {
        const family = face && face.familyName;
        if (!family) continue;
        const style = face.subfamilyName || face.styleName || "";
        entries.push({ family: String(family).trim(), styles: style ? [String(style).trim()] : [] });
      }
    }
  }
  return dedupeFonts(entries);
}

let cache = null;
/** Cached enumeration for the running process (fonts rarely change). */
function getSystemFontsCached() {
  if (!cache) cache = listSystemFonts();
  return cache;
}

function clearSystemFontsCache() {
  cache = null;
}

module.exports = {
  classifyFontFamily,
  dedupeFonts,
  defaultFontDirs,
  listSystemFonts,
  getSystemFontsCached,
  clearSystemFontsCache,
};
