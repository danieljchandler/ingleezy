/**
 * Where a label's box lands over a photo.
 *
 * `camera_words` answers each label with a box as fractions of the image (`x`,
 * `y`, `w`, `h`, top-left origin). The camera page shows the photo in a stage
 * with `object-contain`, so a photo that is not the stage's
 * shape sits inside it with bars on two sides. A box has to be placed inside
 * the picture, not inside the stage, which is what a `Frame` is: where the
 * picture is, as fractions of the stage. Both are pure and take no pixels, so
 * the result is right at any displayed size.
 *
 * The CSS is physical (`left`, `top`) on purpose. A box is a position on a
 * photograph, and a photograph does not flip when the page reads right to left;
 * logical properties (`inset-inline-start`) would mirror every box.
 */

import type { CameraBox } from "../../supabase/functions/_shared/cameraWordsCore";

/** A box as the function returns it: fractions of the image. */
export type PhotoBox = CameraBox;

/** Where the picture sits in its stage, as fractions of the stage. */
export type Frame = PhotoBox;

/** The picture fills the stage. */
export const FULL_FRAME: Frame = { x: 0, y: 0, w: 1, h: 1 };

const usable = (n: number) => Number.isFinite(n) && n > 0;

/**
 * Where an `object-contain` picture sits in a stage. Both arguments are
 * width over height. An aspect that is not a positive finite number gives the
 * whole stage, which is a harmless answer for a box that is about to be drawn.
 */
export function containFrame(stageAspect: number, imageAspect: number): Frame {
  if (!usable(stageAspect) || !usable(imageAspect)) return FULL_FRAME;
  if (imageAspect > stageAspect) {
    // Wider than the stage: full width, bars above and below.
    const h = stageAspect / imageAspect;
    return { x: 0, y: (1 - h) / 2, w: 1, h };
  }
  if (imageAspect < stageAspect) {
    // Taller than the stage: full height, bars left and right.
    const w = imageAspect / stageAspect;
    return { x: (1 - w) / 2, y: 0, w, h: 1 };
  }
  return FULL_FRAME;
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** Percent with at most three decimals, no trailing zeros ("10%", "21.875%"). */
const percent = (fraction: number) => `${Math.round(fraction * 100000) / 1000}%`;

export interface BoxStyle {
  left: string;
  top: string;
  width: string;
  height: string;
}

/**
 * The box as CSS percent of the stage. A box that overshoots the picture is
 * trimmed to it; one that is not a number comes out empty rather than as NaN.
 */
export function boxStyle(box: PhotoBox, frame: Frame = FULL_FRAME): BoxStyle {
  const x0 = clamp01(Number.isFinite(box.x) ? box.x : 0);
  const y0 = clamp01(Number.isFinite(box.y) ? box.y : 0);
  const x1 = clamp01((Number.isFinite(box.x) ? box.x : 0) + (Number.isFinite(box.w) ? box.w : 0));
  const y1 = clamp01((Number.isFinite(box.y) ? box.y : 0) + (Number.isFinite(box.h) ? box.h : 0));
  return {
    left: percent(frame.x + x0 * frame.w),
    top: percent(frame.y + y0 * frame.h),
    width: percent((x1 - x0) * frame.w),
    height: percent((y1 - y0) * frame.h),
  };
}

/** A box clipped to the picture: the part of it a learner can see. */
function visibleBox(box: PhotoBox): { x0: number; y0: number; x1: number; y1: number } {
  const num = (n: number) => (Number.isFinite(n) ? n : 0);
  const x0 = clamp01(num(box.x));
  const y0 = clamp01(num(box.y));
  return { x0, y0, x1: clamp01(num(box.x) + num(box.w)), y1: clamp01(num(box.y) + num(box.h)) };
}

/** Area of the visible part of a box, as a fraction of the picture. */
export function boxArea(box: PhotoBox): number {
  const { x0, y0, x1, y1 } = visibleBox(box);
  return (x1 - x0) * (y1 - y0);
}

/**
 * The items largest box first, each with its place in the reply (`index`), which
 * is what selection and save state are keyed on. Drawn in this order, a small
 * box lands after (on top of) a large one that covers it, so it can still be
 * tapped; the same order is the keyboard's tab order, largest to smallest. Boxes
 * of equal area keep the reply's order.
 */
export function byAreaDescending<T extends { box: PhotoBox }>(items: readonly T[]): Array<{ item: T; index: number }> {
  return items
    .map((item, index) => ({ item, index, area: boxArea(item.box) }))
    .sort((a, b) => (Math.abs(a.area - b.area) > 1e-9 ? b.area - a.area : a.index - b.index))
    .map(({ item, index }) => ({ item, index }));
}

/** The stage's size in CSS pixels. */
export interface StageSize {
  width: number;
  height: number;
}

/** The smallest a tap target should be, in CSS pixels, on each side. */
export const MIN_HIT_PX = 44;

const measured = (stage: StageSize | null): stage is StageSize =>
  stage !== null && usable(stage.width) && usable(stage.height);

const WHOLE: BoxStyle = { left: "0%", top: "0%", width: "100%", height: "100%" };

/** One axis of `hitArea`: the span of at least `min`, centred on [lo, hi] and kept inside [lo0, hi0]. */
function expandSpan(lo: number, hi: number, min: number, lo0: number, hi0: number): { start: number; size: number } {
  const size = Math.min(Math.max(hi - lo, min), hi0 - lo0);
  const centred = (lo + hi) / 2 - size / 2;
  return { start: Math.min(Math.max(centred, lo0), hi0 - size), size };
}

/**
 * The tap target for a box, and where its outline sits inside it.
 *
 * A box on a phone can be a few pixels wide. The button is at least `minPx` on
 * each side, centred on the box and kept inside the picture (`frame`), so it can
 * still be hit; the outline stays the true box, given as percent of the button.
 * Without a measured stage (before layout, or in a test with no layout) the
 * button is the box itself.
 */
export function hitArea(
  box: PhotoBox,
  frame: Frame,
  stage: StageSize | null,
  minPx: number = MIN_HIT_PX,
): { hit: BoxStyle; outline: BoxStyle } {
  if (!measured(stage)) return { hit: boxStyle(box, frame), outline: WHOLE };
  const { x0, y0, x1, y1 } = visibleBox(box);
  // The true box, as fractions of the stage.
  const left = frame.x + x0 * frame.w;
  const right = frame.x + x1 * frame.w;
  const top = frame.y + y0 * frame.h;
  const bottom = frame.y + y1 * frame.h;

  const h = expandSpan(left, right, minPx / stage.width, frame.x, frame.x + frame.w);
  const v = expandSpan(top, bottom, minPx / stage.height, frame.y, frame.y + frame.h);
  const inside = (start: number, size: number, from: number, to: number) => ({
    start: size > 0 ? (from - start) / size : 0,
    size: size > 0 ? (to - from) / size : 1,
  });
  const ox = inside(h.start, h.size, left, right);
  const oy = inside(v.start, v.size, top, bottom);
  return {
    hit: { left: percent(h.start), top: percent(v.start), width: percent(h.size), height: percent(v.size) },
    outline: { left: percent(ox.start), top: percent(oy.start), width: percent(ox.size), height: percent(oy.size) },
  };
}

/** Room a label needs: about 72 x 28 CSS px of box to sit inside it. */
const LABEL_ROOM_W_PX = 72;
const LABEL_ROOM_H_PX = 28;
/** Height a label takes when it sits above a box. */
const LABEL_ABOVE_PX = 20;

/**
 * Where a box's label goes. Inside when the box has room for it; otherwise above
 * the box, or below it when the box is too near the top of the picture for a
 * label to fit above. An unmeasured stage keeps the label inside.
 */
export function labelPlacement(box: PhotoBox, frame: Frame, stage: StageSize | null): "inside" | "above" | "below" {
  if (!measured(stage)) return "inside";
  const { x0, y0, x1, y1 } = visibleBox(box);
  const widthPx = (x1 - x0) * frame.w * stage.width;
  const heightPx = (y1 - y0) * frame.h * stage.height;
  if (widthPx >= LABEL_ROOM_W_PX && heightPx >= LABEL_ROOM_H_PX) return "inside";
  const topPx = (frame.y + y0 * frame.h) * stage.height;
  return topPx >= LABEL_ABOVE_PX ? "above" : "below";
}
