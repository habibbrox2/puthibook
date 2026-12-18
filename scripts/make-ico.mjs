// Rebuild assets/brand/puthiflow.ico from the generated PNG set.
//
// Windows expects a multi-resolution ICO: a single 16x16 entry is upscaled
// everywhere else (taskbar, Alt-Tab, Explorer, installer). Each entry embeds
// the PNG bytes directly (supported since Windows Vista). 256 is the ICO
// maximum, so the 512 PNG is intentionally not included.
//
// Usage: node scripts/make-ico.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PNG_DIR = path.join(ROOT, "assets", "brand", "icon-pngs");
const OUTPUT = path.join(ROOT, "assets", "brand", "puthiflow.ico");
export const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256];

const entries = ICO_SIZES.map((size) => ({
  size,
  data: fs.readFileSync(path.join(PNG_DIR, `puthiflow-icon-${size}.png`)),
}));

const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0); // reserved
header.writeUInt16LE(1, 2); // type: icon
header.writeUInt16LE(entries.length, 4);

const directory = Buffer.alloc(entries.length * 16);
let offset = header.length + directory.length;
entries.forEach(({ size, data }, index) => {
  const at = index * 16;
  // 256 is encoded as 0 in the one-byte dimension fields.
  directory.writeUInt8(size === 256 ? 0 : size, at);
  directory.writeUInt8(size === 256 ? 0 : size, at + 1);
  directory.writeUInt8(0, at + 2); // palette colours
  directory.writeUInt8(0, at + 3); // reserved
  directory.writeUInt16LE(1, at + 4); // colour planes
  directory.writeUInt16LE(32, at + 6); // bits per pixel
  directory.writeUInt32LE(data.length, at + 8);
  directory.writeUInt32LE(offset, at + 12);
  offset += data.length;
});

fs.writeFileSync(
  OUTPUT,
  Buffer.concat([header, directory, ...entries.map((entry) => entry.data)])
);
console.log(`Wrote ${OUTPUT} with sizes ${ICO_SIZES.join(", ")}`);
