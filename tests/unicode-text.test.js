/**
 * @jest-environment node
 *
 * Bangla / mixed-script handling in the pure text modules. Visual shaping is
 * pdf-lib's limitation; these tests prove the text layer keeps code points.
 */
const { fieldValueOf } = require("../src/form-fields.js");
const { findTextLineAt, textBoxesForItems } = require("../src/text-detect.js");

const SCALE = 2;
// Realistic y-down pdf.js viewport transform (200pt-tall page at scale 2).
const transform = [SCALE, 0, 0, -SCALE, 0, 200 * SCALE];
const item = (str, x, y, width, fontSize = 12) => ({
  str,
  width,
  transform: [fontSize, 0, 0, fontSize, x, y],
});

describe("Bangla text handling", () => {
  test("keeps Bangla strings intact in detected boxes", () => {
    const boxes = textBoxesForItems([item("বাংলা লেখা", 10, 100, 60)], transform, SCALE);
    expect(boxes).toHaveLength(1);
    expect(boxes[0].text).toBe("বাংলা লেখা");
    expect(boxes[0].width).toBeGreaterThan(0);
    expect(boxes[0].height).toBeGreaterThan(0);
  });

  test("joins a mixed Bangla-English line without dropping characters", () => {
    const boxes = textBoxesForItems(
      [item("বাংলা", 10, 100, 30), item("English", 45, 100, 45)],
      transform,
      SCALE
    );
    // Both runs share a baseline; click inside the first one.
    const line = findTextLineAt(boxes, { x: 20, y: 190 });
    expect(line.text).toBe("বাংলা English");
    expect(line.boxes).toHaveLength(2);
  });

  test("normalizes Bangla form values without transliteration", () => {
    const field = { getText: () => "নাম: হাবিব ১২৩" };
    expect(fieldValueOf(field, "text")).toBe("নাম: হাবিব ১২৩");
  });
});
