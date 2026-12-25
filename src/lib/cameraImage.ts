/**
 * Getting a learner's photo ready to leave the browser.
 *
 * The photo is drawn onto a canvas, shrunk so its longest side is at most 1024
 * px, and encoded again as a JPEG. That does three jobs at once: the upload is
 * a few hundred kilobytes, far under what `camera_words` accepts; the
 * model does not need more pixels than this; and a canvas carries
 * nothing of the original file, so its EXIF (where it was taken, with what) is
 * gone before anything is sent. It also converts: whatever the picker gave (PNG, WebP,
 * HEIC), what leaves is always this canvas's JPEG, on both decode paths, because
 * `camera_words` takes a JPEG only.
 *
 * The result lives in memory. Nothing here writes to storage.
 */

import { MAX_IMAGE_BYTES } from "../../supabase/functions/_shared/cameraWordsCore";

/** The longest side sent, in pixels. */
export const MAX_SIDE = 1024;
/** JPEG quality. Labels survive far lower; this keeps small objects readable. */
export const JPEG_QUALITY = 0.85;
/** The most `camera_words` accepts, decoded. A 1024 px JPEG is nowhere near. */
export { MAX_IMAGE_BYTES as MAX_UPLOAD_BYTES };

export type PhotoErrorKind = "not_image" | "unreadable" | "too_large";

export class PhotoError extends Error {
  readonly kind: PhotoErrorKind;
  constructor(kind: PhotoErrorKind) {
    super(PHOTO_ERROR_COPY[kind]);
    this.name = "PhotoError";
    this.kind = kind;
  }
}

/** What the page says for each. */
export const PHOTO_ERROR_COPY: Record<PhotoErrorKind, string> = {
  not_image: "هذا الملف ليس صورة. اختر صورة من صورك.",
  unreadable: "تعذّرت قراءة الصورة. جرّب صورة أخرى.",
  too_large: "الصورة كبيرة جداً. جرّب صورة أصغر.",
};

export interface PreparedPhoto {
  /** The JPEG that will be sent, and shown: the box positions refer to it. */
  blob: Blob;
  /** The same bytes as raw base64, no `data:` prefix: what the function takes. */
  base64: string;
  mimeType: "image/jpeg";
  width: number;
  height: number;
}

/** `width` by `height` scaled down so the longest side is at most `maxSide`. Never enlarges. */
export function fitWithin(width: number, height: number, maxSide: number): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= maxSide) return { width, height };
  const scale = maxSide / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

interface Decoded {
  source: CanvasImageSource;
  width: number;
  height: number;
  release: () => void;
}

/** Decode with the camera's orientation applied, falling back to an <img>. */
async function decode(file: Blob): Promise<Decoded> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        release: () => bitmap.close?.(),
      };
    } catch {
      // fall through to the element route
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("decode"));
      el.src = url;
    });
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, release: () => {} };
  } catch {
    throw new PhotoError("unreadable");
  } finally {
    URL.revokeObjectURL(url);
  }
}

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new PhotoError("unreadable"));
    reader.onload = () => {
      const text = String(reader.result ?? "");
      const comma = text.indexOf(",");
      resolve(comma === -1 ? "" : text.slice(comma + 1));
    };
    reader.readAsDataURL(blob);
  });
}

export async function preparePhoto(
  file: Blob,
  options: { maxSide?: number; quality?: number } = {},
): Promise<PreparedPhoto> {
  if (!file.type.startsWith("image/")) throw new PhotoError("not_image");

  const decoded = await decode(file);
  try {
    if (!(decoded.width > 0) || !(decoded.height > 0)) throw new PhotoError("unreadable");
    const { width, height } = fitWithin(decoded.width, decoded.height, options.maxSide ?? MAX_SIDE);

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    let blob: Blob | null;
    try {
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new PhotoError("unreadable");
      // JPEG has no alpha: a transparent PNG would otherwise come out black.
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(decoded.source, 0, 0, width, height);

      blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", options.quality ?? JPEG_QUALITY),
      );
    } finally {
      // iOS Safari caps the memory canvases hold in total and does not free one
      // until it is resized, so a few photos in a row would start to fail.
      canvas.width = 0;
      canvas.height = 0;
    }
    if (!blob || blob.size === 0) throw new PhotoError("unreadable");
    if (blob.size > MAX_IMAGE_BYTES) throw new PhotoError("too_large");

    return { blob, base64: await toBase64(blob), mimeType: "image/jpeg", width, height };
  } finally {
    decoded.release();
  }
}
