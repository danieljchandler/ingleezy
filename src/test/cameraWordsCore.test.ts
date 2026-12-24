import { describe, expect, it } from "vitest";
import { checkPhoto, MAX_IMAGE_BYTES, MAX_ITEMS, parseCameraItems } from "../../supabase/functions/_shared/cameraWordsCore";

const thing = (over: Record<string, unknown> = {}) => ({ english: "cup", arabic: "كوب", box_2d: [100, 200, 500, 600], ...over });

describe("checkPhoto", () => {
  it("takes a JPEG and nothing else", () => {
    expect(checkPhoto("/9j/4AAQ")).toEqual({ ok: true, dataUrl: "data:image/jpeg;base64,/9j/4AAQ" });
    for (const bad of [undefined, "", 5, "iVBORw0KGgo=", "/9j/ not base64", "data:image/jpeg;base64,/9j/4AAQ"]) {
      expect(checkPhoto(bad)).toEqual({ ok: false, error: "bad_photo" });
    }
  });

  it("refuses one that is too large", () => {
    expect(checkPhoto(`/9j/${"A".repeat(Math.ceil((MAX_IMAGE_BYTES * 4) / 3))}`)).toEqual({ ok: false, error: "photo_too_large" });
  });
});

describe("parseCameraItems", () => {
  it("turns the model's box into fractions of the picture", () => {
    expect(parseCameraItems({ objects: [thing({ english: " Coffee  Cup " })] })).toEqual([
      { english: "coffee cup", arabic: "كوب", box: { x: 0.2, y: 0.1, w: expect.closeTo(0.4, 6), h: 0.4 } },
    ]);
  });

  it("drops people, repeats, wrong scripts and impossible boxes", () => {
    expect(
      parseCameraItems({
        objects: [
          thing({ english: "young woman" }),
          thing({ english: "كوب" }),
          thing({ arabic: "cup" }),
          thing({ box_2d: [500, 600, 100, 200] }),
          thing({ box_2d: [1, 2, 3] }),
          null,
          thing(),
          thing(),
        ],
      }),
    ).toHaveLength(1);
  });

  it("caps the list, and tells an empty photo from an unusable reply", () => {
    const names = ["cup", "table", "chair", "lamp", "door", "window", "phone", "book"];
    expect(parseCameraItems({ objects: names.map((english) => thing({ english })) })).toHaveLength(MAX_ITEMS);
    expect(parseCameraItems({ objects: [] })).toEqual([]);
    expect(parseCameraItems("no")).toBeNull();
  });
});
