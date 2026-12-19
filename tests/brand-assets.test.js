/**
 * @jest-environment node
 */
const fs = require("fs");
const path = require("path");

const ICO_PATH = path.join(__dirname, "..", "assets", "brand", "puthiflow.ico");
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47];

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

describe("Windows app icon", () => {
  test("contains every Windows display size, not just 16x16", () => {
    const { entries } = readIco(ICO_PATH);
    const sizes = entries.map((entry) => entry.width).sort((a, b) => a - b);
    expect(sizes).toEqual([16, 24, 32, 48, 64, 128, 256]);
    for (const entry of entries) {
      expect(entry.height).toBe(entry.width);
    }
  });

  test("every entry points at real PNG data inside the file", () => {
    const { data, entries } = readIco(ICO_PATH);
    for (const entry of entries) {
      expect(entry.offset + entry.bytes).toBeLessThanOrEqual(data.length);
      const signature = [...data.subarray(entry.offset, entry.offset + 4)];
      expect(signature).toEqual(PNG_SIGNATURE);
    }
  });
});
