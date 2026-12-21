/**
 * @jest-environment node
 */
const fs = require("fs");
const path = require("path");

const BRAND_DIR = path.join(__dirname, "..", "assets", "brand", "puthibook");
const ICO_PATH = path.join(BRAND_DIR, "puthibook.ico");
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47];
const SIZES = [16, 24, 32, 48, 64, 128, 256, 512];

function readIco(file) {
  const data = fs.readFileSync(file);
  const count = data.readUInt16LE(4);
  const entries = [];
  for (let i = 0; i < count; i += 1) {
    const at = 6 + i * 16;
    entries.push({
      width: data[at] === 0 ? 256 : data[at],
      height: data[at + 1] === 0 ? 256 : data[at + 1],
      bytes: data.readUInt32LE(at + 8),
      offset: data.readUInt32LE(at + 12),
    });
  }
  return { data, entries };
}

describe("PuthiBook SVG masters", () => {
  const masters = [
    "puthibook-mark.svg",
    "puthibook-icon.svg",
    "puthibook-adaptive-foreground.svg",
    "puthibook-adaptive-background.svg",
    "puthibook-monochrome.svg",
    "puthibook-wordmark-horizontal-light.svg",
    "puthibook-wordmark-horizontal-dark.svg",
    "puthibook-wordmark-vertical-light.svg",
    "puthibook-wordmark-vertical-dark.svg",
  ];

  test.each(masters)("%s exists and is an SVG document", (file) => {
    const text = fs.readFileSync(path.join(BRAND_DIR, file), "utf8");
    expect(text).toContain("<svg");
    expect(text).toContain("viewBox=");
  });
});

describe("PuthiBook raster families", () => {
  test.each(SIZES)("mark and icon PNGs exist at %ipx with a PNG signature", (size) => {
    for (const prefix of ["puthibook-mark", "puthibook-icon"]) {
      const file = path.join(BRAND_DIR, "png", `${prefix}-${size}.png`);
      const data = fs.readFileSync(file);
      expect(data.length).toBeGreaterThan(0);
      expect([...data.subarray(0, 4)]).toEqual(PNG_SIGNATURE);
    }
  });

  test("Windows ICO contains every display size with real PNG entries", () => {
    const { data, entries } = readIco(ICO_PATH);
    const sizes = entries.map((entry) => entry.width).sort((a, b) => a - b);
    expect(sizes).toEqual([16, 24, 32, 48, 64, 128, 256]);
    for (const entry of entries) {
      expect(entry.height).toBe(entry.width);
      expect(entry.offset + entry.bytes).toBeLessThanOrEqual(data.length);
      expect([...data.subarray(entry.offset, entry.offset + 4)]).toEqual(PNG_SIGNATURE);
    }
  });

  test("Android adaptive layers exist at the xxxhdpi density", () => {
    const res = path.join(
      __dirname,
      "..",
      "puthiflow-android",
      "android",
      "app",
      "src",
      "main",
      "res",
      "mipmap-xxxhdpi"
    );
    for (const file of ["ic_launcher_foreground.png", "ic_launcher_background.png"]) {
      const data = fs.readFileSync(path.join(res, file));
      expect(data.length).toBeGreaterThan(0);
      expect([...data.subarray(0, 4)]).toEqual(PNG_SIGNATURE);
    }
  });
});
