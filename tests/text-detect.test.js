/**
 * @jest-environment node
 *
 * Text-zone detection: display-space boxes from pdf.js text content, the
 * click -> line hit test used by the "Edit text" tool, and the conversion into
 * annotation-editor layer coordinates.
 */
const {
  boxContainsPoint,
  composeTransform,
  findTextLineAt,
  layerOffsetForBox,
  textBoxForItem,
  textBoxesForItems,
} = require("../src/text-detect.js");

const SCALE = 2;
// pdf.js viewport transform for an unrotated page: display y is flipped
// (PDF y-up to display y-down), so displayY = PAGE_HEIGHT * SCALE - y * SCALE.
const PAGE_HEIGHT = 200;
const transform = [SCALE, 0, 0, -SCALE, 0, PAGE_HEIGHT * SCALE];

const item = (str, x, y, width, fontSize = 10) => ({
  str,
  width,
  transform: [fontSize, 0, 0, fontSize, x, y],
});

describe("composeTransform", () => {
  test("matches pdf.js' affine composition order", () => {
    const translate = [1, 0, 0, 1, 10, 20];
    const scale = [2, 0, 0, 3, 0, 0];
    expect(composeTransform(translate, scale)).toEqual([2, 0, 0, 3, 10, 20]);
  });
});

describe("textBoxForItem", () => {
  test("maps a text item into display pixels", () => {
    const box = textBoxForItem(item("Hello", 10, 100, 30), transform, SCALE);
    expect(box).toEqual({
      text: "Hello",
      left: 20,
      top: 180, // baseline display y 200 minus font height 20
      width: 60,
      height: 20,
      angle: 0,
    });
  });

  test("draws the box above the baseline for a real y-down viewport", () => {
    const box = textBoxForItem(item("Hello", 10, 100, 30), transform, SCALE);
    // Glyphs sit between the box top and the baseline, not below the baseline.
    expect(box.top + box.height).toBe(200);
    expect(box.top).toBe(180);
  });

  test("skips whitespace-only and empty items", () => {
    expect(textBoxForItem(item("   ", 0, 0, 10), transform, SCALE)).toBeNull();
    expect(textBoxForItem({ str: "", width: 10, transform: [1, 0, 0, 1, 0, 0] }, transform, SCALE)).toBeNull();
  });

  test("boxes every visible item and drops zero-width runs", () => {
    const boxes = textBoxesForItems(
      [item("One", 0, 100, 20), item("", 0, 80, 10), item("Two", 40, 100, 20)],
      transform,
      SCALE
    );
    // Same-line fragments merge into one readable line box.
    expect(boxes.map((box) => box.text)).toEqual(["One Two"]);
  });

  test("keeps far-apart same-line fields as separate boxes", () => {
    const boxes = textBoxesForItems(
      [item("Left", 0, 100, 20), item("Right", 200, 100, 20)],
      transform,
      SCALE
    );
    expect(boxes.map((box) => box.text)).toEqual(["Left", "Right"]);
  });

  test("reports the text angle for a rotated viewport", () => {
    // pdf.js 90° clockwise viewport: PDF x becomes display y, and the glyph
    // up-axis points right on screen.
    const rotated = [0, SCALE, SCALE, 0, 0, 0];
    const box = textBoxForItem(item("Sideways", 10, 100, 40), rotated, SCALE);
    expect(box.angle).toBe(90);
    expect(box.left).toBe(200);
    expect(box.top).toBe(20);
    expect(box.width).toBe(20); // font height now spans horizontally
    expect(box.height).toBe(80); // the text run now spans vertically
  });

  test("keeps the glyph axis correct at 180° and 270° viewport rotations", () => {
    // Page 300×200pt at scale 2; pdf.js viewport transforms for 180°/270°.
    const turned180 = textBoxForItem(
      item("Turned", 10, 100, 40),
      [-SCALE, 0, 0, SCALE, 300 * SCALE, 0],
      SCALE
    );
    expect(turned180).toMatchObject({
      left: 500,
      top: 200,
      width: 80,
      height: 20,
      angle: 180,
    });

    const turned270 = textBoxForItem(
      item("Turned", 10, 100, 40),
      [0, -SCALE, -SCALE, 0, 200 * SCALE, 300 * SCALE],
      SCALE
    );
    expect(turned270).toMatchObject({
      left: 180,
      top: 500,
      width: 20,
      height: 80,
      angle: 270,
    });
  });

  test("follows a rotated text matrix (vertical run) under an unrotated viewport", () => {
    // Text matrix rotates the run 90° counter-clockwise in PDF space.
    const verticalRun = {
      str: "Vertical",
      width: 40,
      transform: [0, 10, -10, 0, 100, 100],
    };
    const box = textBoxForItem(verticalRun, transform, SCALE);
    expect(box).toMatchObject({
      left: 180,
      top: 120,
      width: 20,
      height: 80,
      angle: 270,
    });
  });
});

describe("boxContainsPoint", () => {
  const box = { text: "x", left: 20, top: 180, width: 60, height: 20, angle: 0 };

  test("hits inside the box and near its edges", () => {
    expect(boxContainsPoint(box, { x: 50, y: 190 })).toBe(true);
    expect(boxContainsPoint(box, { x: 20, y: 190 })).toBe(true);
    expect(boxContainsPoint(box, { x: 80, y: 190 })).toBe(true);
  });

  test("misses outside the box", () => {
    expect(boxContainsPoint(box, { x: 5, y: 190 })).toBe(false);
    expect(boxContainsPoint(box, { x: 50, y: 100 })).toBe(false);
  });
});

describe("findTextLineAt", () => {
  const boxes = textBoxesForItems(
    [
      item("The quick", 10, 100, 45),
      item("brown fox", 60, 100, 45),
      item("Jumps high", 10, 80, 50),
    ],
    transform,
    SCALE
  );

  test("joins the items on the clicked line", () => {
    const line = findTextLineAt(boxes, { x: 30, y: 190 });
    expect(line.text).toBe("The quick brown fox");
    // Boxes arrive pre-merged; the line still exposes its fragment boxes.
    const fragments = line.boxes.flatMap((b) => b.boxes || [b]);
    expect(fragments).toHaveLength(2);
    expect(line.rect.width).toBeCloseTo((60 + 45 - 10) * SCALE);
  });

  test("returns null when the click misses the text", () => {
    expect(findTextLineAt(boxes, { x: 30, y: 20 })).toBeNull();
    expect(findTextLineAt([], { x: 0, y: 0 })).toBeNull();
  });

  test("does not join a distant same-baseline box into the clicked line", () => {
    // Two fragments 40px apart plus a separate block far to the right on the
    // same baseline (like two signature seals on one row).
    const row = [
      { text: "Assistant to Registrar", left: 10, top: 100, width: 120, height: 14, angle: 0 },
      { text: "(Preparation, Verification)", left: 10, top: 116, width: 140, height: 14, angle: 0 },
      { text: "Registrar", left: 600, top: 101, width: 60, height: 14, angle: 0 },
    ];
    const line = findTextLineAt(row, { x: 20, y: 106 });
    expect(line.text).toBe("Assistant to Registrar");
    expect(line.rect.width).toBeCloseTo(120);
  });

  test("tolerates a click near the top or bottom edge of the line", () => {
    expect(findTextLineAt(boxes, { x: 30, y: 181 })).not.toBeNull();
    expect(findTextLineAt(boxes, { x: 30, y: 201 })).not.toBeNull();
  });

  test("picks the line the click actually landed on", () => {
    const line = findTextLineAt(boxes, { x: 30, y: 230 });
    expect(line.text).toBe("Jumps high");
  });

  test("groups vertical text by its x centre instead of its y centre", () => {
    const vertical = [
      { text: "A", left: 100, top: 40, width: 10, height: 20, angle: 90 },
      { text: "B", left: 100, top: 70, width: 10, height: 20, angle: 90 },
      { text: "C", left: 160, top: 40, width: 10, height: 20, angle: 90 },
    ];
    const line = findTextLineAt(vertical, { x: 105, y: 50 });
    expect(line.text).toBe("A B");
    expect(line.boxes).toHaveLength(2);
  });

  test("merges vertical fragments into one column box", () => {
    const { mergeLineBoxes } = require("../src/text-detect.js");
    const merged = mergeLineBoxes([
      { text: "A", left: 100, top: 40, width: 10, height: 20, angle: 90 },
      { text: "B", left: 100, top: 70, width: 10, height: 20, angle: 90 },
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0].text).toBe("A B");
    expect(merged[0].height).toBe(50);
  });
});

describe("layerOffsetForBox", () => {
  test("maps a display box to the unrotated layer origin", () => {
    const view = { pageWidth: 600, pageHeight: 800, rotation: 0, scale: 2 };
    // Display (40, 160) -> page (20, 720) with y-up, then scaled: (40, 160).
    expect(layerOffsetForBox({ left: 40, top: 160 }, view)).toEqual({ x: 40, y: 160 });
  });

  test("accounts for a 90° viewport rotation", () => {
    const view = { pageWidth: 600, pageHeight: 800, rotation: 90, scale: 1 };
    // Display (10, 20): viewportToPagePoint -> { x: 20, y: 10 }.
    expect(layerOffsetForBox({ left: 10, top: 20 }, view)).toEqual({ x: 20, y: 790 });
  });

  test("accounts for 180° and 270° viewport rotations", () => {
    const base = { pageWidth: 600, pageHeight: 800, scale: 1 };
    // 180°: page point { x: 600 - 10, y: 20 } -> layer y = 800 - 20.
    expect(layerOffsetForBox({ left: 10, top: 20 }, { ...base, rotation: 180 })).toEqual({
      x: 590,
      y: 780,
    });
    // 270°: page point { x: 600 - 20, y: 800 - 10 } -> layer y = 800 - 790.
    expect(layerOffsetForBox({ left: 10, top: 20 }, { ...base, rotation: 270 })).toEqual({
      x: 580,
      y: 10,
    });
  });

  test("keeps the mapping correct at non-integer zoom levels", () => {
    const view = { pageWidth: 600, pageHeight: 800, rotation: 0, scale: 1.5 };
    // Display (30, 45) -> page (20, 770) -> layer (30, 45).
    expect(layerOffsetForBox({ left: 30, top: 45 }, view)).toEqual({ x: 30, y: 45 });
  });
});
