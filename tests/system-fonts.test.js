/**
 * @jest-environment node
 *
 * Installed-font enumeration: classification (Bijoy vs Bengali Unicode),
 * de-duplication, and Windows Fonts folder scanning with injected deps.
 */
const {
  classifyFontFamily,
  dedupeFonts,
  defaultFontDirs,
  listSystemFonts,
} = require("../src/system-fonts");

describe("classifyFontFamily", () => {
  test("recognizes legacy Bijoy families", () => {
    for (const name of ["SutonnyMJ", "SutonnyOMJ", "SutonnySushreeMJ", "TonnyBanglaMJ", "SomeBijoyFont"]) {
      expect(classifyFontFamily(name).bijoy).toBe(true);
    }
  });

  test("recognizes Bengali Unicode families", () => {
    for (const name of ["Nirmala UI", "Noto Sans Bengali", "Kalpurush", "SolaimanLipi", "Siyam Rupali", "Vrinda", "Hind Siliguri"]) {
      const c = classifyFontFamily(name);
      expect(c.bengali).toBe(true);
      expect(c.bijoy).toBe(false);
    }
  });

  test("general fonts are neither", () => {
    expect(classifyFontFamily("Arial")).toEqual({ bijoy: false, bengali: false });
    expect(classifyFontFamily("")).toEqual({ bijoy: false, bengali: false });
  });
});

describe("dedupeFonts", () => {
  test("merges styles per family case-insensitively and sorts", () => {
    const fonts = dedupeFonts([
      { family: "Arial", styles: ["Regular"] },
      { family: "arial", styles: ["Bold", "Regular"] },
      { family: "SutonnyMJ", styles: ["Regular"] },
      { family: "  ", styles: [] },
    ]);
    expect(fonts.map((f) => f.family)).toEqual(["Arial", "SutonnyMJ"]);
    expect(fonts[0].styles).toEqual(["Regular", "Bold"]);
    expect(fonts[1].bijoy).toBe(true);
  });
});

describe("defaultFontDirs", () => {
  test("includes machine and per-user Windows Fonts folders", () => {
    const dirs = defaultFontDirs(
      { WINDIR: "C:\\Windows", LOCALAPPDATA: "C:\\Users\\x\\AppData\\Local" },
      "win32"
    );
    expect(dirs).toEqual([
      "C:\\Windows\\Fonts",
      "C:\\Users\\x\\AppData\\Local\\Microsoft\\Windows\\Fonts",
    ]);
    expect(defaultFontDirs({}, "linux")).toEqual([]);
  });
});

describe("listSystemFonts", () => {
  test("parses TTF and TTC, skips bad files and non-fonts", () => {
    const readdirSync = () => [
      { name: "arial.ttf", isFile: () => true },
      { name: "sutonny.ttc", isFile: () => true },
      { name: "broken.ttf", isFile: () => true },
      { name: "notes.txt", isFile: () => true },
      { name: "subdir", isFile: () => false },
    ];
    const openFont = (file) => {
      if (file.endsWith("arial.ttf")) return { familyName: "Arial", subfamilyName: "Regular" };
      if (file.endsWith("sutonny.ttc")) {
        return {
          fonts: [
            { familyName: "SutonnyMJ", subfamilyName: "Regular" },
            { familyName: "SutonnyOMJ", subfamilyName: "Regular" },
          ],
        };
      }
      throw new Error("corrupt");
    };
    const fonts = listSystemFonts({ dirs: ["C:\\Windows\\Fonts"], readdirSync, openFont });
    expect(fonts.map((f) => f.family)).toEqual(["Arial", "SutonnyMJ", "SutonnyOMJ"]);
    expect(fonts.find((f) => f.family === "SutonnyMJ").bijoy).toBe(true);
  });

  test("missing folders are skipped, not fatal", () => {
    const fonts = listSystemFonts({
      dirs: ["C:\\Nope\\Fonts"],
      readdirSync: () => { throw new Error("ENOENT"); },
      openFont: () => { throw new Error("unused"); },
    });
    expect(fonts).toEqual([]);
  });
});
