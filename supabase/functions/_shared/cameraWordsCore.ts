/**
 * The pure half of camera_words: which photos are taken, and what a model's
 * list of objects may become. Nothing here logs, and no error carries any part
 * of the picture.
 */

/** The page sends a JPEG of at most 1024 px, a few hundred KB. */
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const MAX_ITEMS = 6;

/** Fractions of the picture, from its top left corner. */
export interface CameraBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CameraItem {
  english: string;
  arabic: string;
  box: CameraBox;
}

export type PhotoCheck = { ok: true; dataUrl: string } | { ok: false; error: "bad_photo" | "photo_too_large" };

/** A base64 JPEG, judged by its length before it is decoded and by its first bytes. */
export function checkPhoto(image: unknown): PhotoCheck {
  if (typeof image !== "string" || image.length === 0) return { ok: false, error: "bad_photo" };
  if (image.length > Math.ceil(MAX_IMAGE_BYTES / 3) * 4) return { ok: false, error: "photo_too_large" };
  // "/9j/" is FF D8 FF: how every JPEG begins.
  if (!image.startsWith("/9j/") || !/^[A-Za-z0-9+/]+={0,2}$/.test(image)) return { ok: false, error: "bad_photo" };
  return { ok: true, dataUrl: `data:image/jpeg;base64,${image}` };
}

/** Gemini's [ymin, xmin, ymax, xmax] out of 1000, as fractions, or null when it is not a box. */
function boxFrom(value: unknown): CameraBox | null {
  if (!Array.isArray(value) || value.length !== 4 || !value.every((n) => Number.isFinite(n))) return null;
  const [y0, x0, y1, x1] = (value as number[]).map((n) => Math.min(1, Math.max(0, n / 1000)));
  return x1 - x0 >= 0.01 && y1 - y0 >= 0.01 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

/** People are never named, whatever the model was told. */
const PERSON = /\b(person|people|man|men|woman|women|boy|girl|child|children|kid|baby|face|human|lady|guy|body|hand|arm|leg|head|hair)\b/;

/** The objects worth showing. Null means the reply was not a list at all, which is a failure and not an empty photo. */
export function parseCameraItems(output: unknown): CameraItem[] | null {
  const list = (output as { objects?: unknown } | null)?.objects;
  if (!Array.isArray(list)) return null;
  const seen = new Set<string>();
  const out: CameraItem[] = [];
  for (const raw of list) {
    if (out.length >= MAX_ITEMS) break;
    if (!raw || typeof raw !== "object") continue;
    const { english, arabic, box_2d } = raw as Record<string, unknown>;
    if (typeof english !== "string" || typeof arabic !== "string") continue;
    const name = english.trim().toLowerCase().replace(/\s+/g, " ");
    const meaning = arabic.trim().replace(/\s+/g, " ");
    if (!/^[a-z][a-z' -]{1,30}$/.test(name) || name.split(" ").length > 3 || PERSON.test(name)) continue;
    if (!/^[\u0621-\u0652\u0670-\u06D3 ]{2,40}$/.test(meaning)) continue;
    const box = boxFrom(box_2d);
    if (!box || seen.has(name)) continue;
    seen.add(name);
    out.push({ english: name, arabic: meaning, box });
  }
  return out;
}
