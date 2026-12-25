import { describe, expect, it } from "vitest";
import { boxStyle, byAreaDescending, containFrame, FULL_FRAME, hitArea, labelPlacement, MIN_HIT_PX } from "./cameraBoxes";

/**
 * Where a label's box lands over the photo. The function gives back the box as
 * fractions of the image (top-left origin); the page draws them as CSS percent
 * of a stage whose picture is fitted with `object-contain`, so a photo whose
 * shape differs from the stage's is letterboxed and a box has to be placed
 * inside the picture, not inside the stage.
 */
describe("containFrame", () => {
  it("is the whole stage when the picture has the stage's shape", () => {
    expect(containFrame(4 / 3, 4 / 3)).toEqual(FULL_FRAME);
  });

  it("letterboxes a picture wider than the stage: bars above and below", () => {
    // A 2:1 picture in a square stage fills the width and half the height.
    expect(containFrame(1, 2)).toEqual({ x: 0, y: 0.25, w: 1, h: 0.5 });
  });

  it("pillarboxes a picture taller than the stage: bars left and right", () => {
    // A phone's 3:4 portrait in a 4:3 stage.
    const frame = containFrame(4 / 3, 3 / 4);
    expect(frame.y).toBe(0);
    expect(frame.h).toBe(1);
    expect(frame.w).toBeCloseTo(0.5625, 6);
    expect(frame.x).toBeCloseTo(0.21875, 6);
  });

  it("falls back to the whole stage for an aspect it cannot use", () => {
    expect(containFrame(0, 1)).toEqual(FULL_FRAME);
    expect(containFrame(1, Number.NaN)).toEqual(FULL_FRAME);
    expect(containFrame(1, -2)).toEqual(FULL_FRAME);
    expect(containFrame(Number.POSITIVE_INFINITY, 1)).toEqual(FULL_FRAME);
  });
});

describe("boxStyle", () => {
  it("turns fractions of the picture into percent of the stage", () => {
    expect(boxStyle({ x: 0.1, y: 0.2, w: 0.3, h: 0.4 })).toEqual({
      left: "10%",
      top: "20%",
      width: "30%",
      height: "40%",
    });
  });

  it("places a box inside the picture when the picture is letterboxed", () => {
    // 2:1 picture in a square stage: the picture spans y 0.25 to 0.75.
    const style = boxStyle({ x: 0.5, y: 0.5, w: 0.25, h: 0.2 }, containFrame(1, 2));
    expect(style).toEqual({ left: "50%", top: "50%", width: "25%", height: "10%" });
  });

  it("places a box inside the picture when the picture is pillarboxed", () => {
    // A box over the whole portrait picture covers exactly the picture's frame.
    const frame = containFrame(4 / 3, 3 / 4);
    const style = boxStyle({ x: 0, y: 0, w: 1, h: 1 }, frame);
    expect(parseFloat(style.left)).toBeCloseTo(21.875, 3);
    expect(parseFloat(style.width)).toBeCloseTo(56.25, 3);
    expect(style.top).toBe("0%");
    expect(style.height).toBe("100%");
  });

  it("keeps a box that overshoots the picture inside it", () => {
    const style = boxStyle({ x: 0.9, y: -0.1, w: 0.5, h: 2 });
    expect(style).toEqual({ left: "90%", top: "0%", width: "10%", height: "100%" });
  });

  it("uses physical properties only, so a right-to-left page does not mirror it", () => {
    // Boxes are positions on a picture, which does not flip with the reading
    // direction. Logical properties (inset-inline-start, margin-inline) would.
    const style = boxStyle({ x: 0.1, y: 0.2, w: 0.3, h: 0.4 });
    expect(Object.keys(style).sort()).toEqual(["height", "left", "top", "width"]);

    document.documentElement.dir = "rtl";
    try {
      expect(boxStyle({ x: 0.1, y: 0.2, w: 0.3, h: 0.4 })).toEqual(style);
    } finally {
      document.documentElement.removeAttribute("dir");
    }
  });
});

const pct = (s: string) => parseFloat(s);
// A 4:3 stage on a phone: 300 x 225 CSS px, so 44 px is 14.667% wide and 19.556% tall.
const STAGE = { width: 300, height: 225 };

describe("byAreaDescending", () => {
  const small = { box: { x: 0.4, y: 0.4, w: 0.05, h: 0.05 } };
  const large = { box: { x: 0, y: 0, w: 1, h: 1 } };
  const medium = { box: { x: 0.2, y: 0.2, w: 0.3, h: 0.3 } };

  it("puts the largest first, keeping each item's place in the reply", () => {
    const ordered = byAreaDescending([small, large, medium]);
    expect(ordered.map((o) => o.index)).toEqual([1, 2, 0]);
    expect(ordered[0].item).toBe(large);
  });

  it("keeps the reply's order between boxes of equal area", () => {
    const a = { box: { x: 0, y: 0, w: 0.2, h: 0.2 } };
    const b = { box: { x: 0.5, y: 0.5, w: 0.2, h: 0.2 } };
    expect(byAreaDescending([a, b]).map((o) => o.index)).toEqual([0, 1]);
    expect(byAreaDescending([b, a]).map((o) => o.index)).toEqual([0, 1]);
  });

  it("measures the part of a box that is inside the picture", () => {
    const hanging = { box: { x: 0.9, y: 0, w: 5, h: 0.1 } }; // 0.1 x 0.1 once trimmed
    const plain = { box: { x: 0, y: 0.5, w: 0.2, h: 0.2 } };
    expect(byAreaDescending([hanging, plain]).map((o) => o.index)).toEqual([1, 0]);
  });
});

describe("hitArea", () => {
  it("is 44 px at least, centred on a box that is smaller", () => {
    expect(MIN_HIT_PX).toBe(44);
    const { hit, outline } = hitArea({ x: 0.49, y: 0.49, w: 0.02, h: 0.02 }, FULL_FRAME, STAGE);
    expect(pct(hit.width)).toBeCloseTo((44 / 300) * 100, 2);
    expect(pct(hit.height)).toBeCloseTo((44 / 225) * 100, 2);
    // Same centre as the box: (0.5, 0.5).
    expect(pct(hit.left) + pct(hit.width) / 2).toBeCloseTo(50, 1);
    expect(pct(hit.top) + pct(hit.height) / 2).toBeCloseTo(50, 1);
    // The outline is still the true box (6 x 4.5 px), placed inside the hit area.
    expect((pct(outline.width) / 100) * 44).toBeCloseTo(6, 0);
    expect((pct(outline.height) / 100) * 44).toBeCloseTo(4.5, 0);
  });

  it("only grows the side that is too small", () => {
    const { hit } = hitArea({ x: 0.2, y: 0.5, w: 0.5, h: 0.01 }, FULL_FRAME, STAGE);
    expect(hit.width).toBe("50%");
    expect(pct(hit.height)).toBeCloseTo((44 / 225) * 100, 2);
  });

  it("stays inside the frame at a corner and an edge", () => {
    const topLeft = hitArea({ x: 0, y: 0, w: 0.02, h: 0.02 }, FULL_FRAME, STAGE);
    expect(topLeft.hit.left).toBe("0%");
    expect(topLeft.hit.top).toBe("0%");
    expect(topLeft.outline.left).toBe("0%");
    expect(topLeft.outline.top).toBe("0%");

    const bottomRight = hitArea({ x: 0.98, y: 0.98, w: 0.02, h: 0.02 }, FULL_FRAME, STAGE);
    expect(pct(bottomRight.hit.left) + pct(bottomRight.hit.width)).toBeCloseTo(100, 1);
    expect(pct(bottomRight.hit.top) + pct(bottomRight.hit.height)).toBeCloseTo(100, 1);
    // The true box is still wholly inside what can be tapped.
    expect(pct(bottomRight.outline.left) + pct(bottomRight.outline.width)).toBeLessThanOrEqual(100.01);
  });

  it("stays inside the picture, not the stage, when the photo is letterboxed", () => {
    const frame = containFrame(4 / 3, 3 / 4); // pillarboxed: x from 21.875% to 78.125%
    const { hit } = hitArea({ x: 0, y: 0.5, w: 0.01, h: 0.01 }, frame, STAGE);
    expect(pct(hit.left)).toBeCloseTo(frame.x * 100, 2);
    const right = hitArea({ x: 0.99, y: 0.5, w: 0.01, h: 0.01 }, frame, STAGE);
    expect(pct(right.hit.left) + pct(right.hit.width)).toBeCloseTo((frame.x + frame.w) * 100, 1);
  });

  it("leaves a box that is already big enough exactly as it was", () => {
    const box = { x: 0.1, y: 0.2, w: 0.3, h: 0.4 };
    const { hit, outline } = hitArea(box, FULL_FRAME, STAGE);
    expect(hit).toEqual(boxStyle(box, FULL_FRAME));
    expect(outline).toEqual({ left: "0%", top: "0%", width: "100%", height: "100%" });
  });

  it("does not grow a box it cannot measure a stage for", () => {
    const box = { x: 0.49, y: 0.49, w: 0.02, h: 0.02 };
    for (const stage of [null, { width: 0, height: 0 }]) {
      const { hit, outline } = hitArea(box, FULL_FRAME, stage);
      expect(hit).toEqual(boxStyle(box, FULL_FRAME));
      expect(outline.width).toBe("100%");
    }
  });
});

describe("labelPlacement", () => {
  it("keeps the label inside a box that has room for it", () => {
    expect(labelPlacement({ x: 0.1, y: 0.3, w: 0.5, h: 0.5 }, FULL_FRAME, STAGE)).toBe("inside");
  });

  it("puts it above a box too small to hold it", () => {
    expect(labelPlacement({ x: 0.49, y: 0.49, w: 0.02, h: 0.02 }, FULL_FRAME, STAGE)).toBe("above");
  });

  it("puts it below when a small box is too near the top for the label to sit above", () => {
    expect(labelPlacement({ x: 0.49, y: 0.01, w: 0.02, h: 0.02 }, FULL_FRAME, STAGE)).toBe("below");
  });

  it("is inside when the stage is not measured yet", () => {
    expect(labelPlacement({ x: 0.49, y: 0.49, w: 0.02, h: 0.02 }, FULL_FRAME, null)).toBe("inside");
  });
});
