import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fitWithin, MAX_UPLOAD_BYTES, PhotoError, preparePhoto } from "./cameraImage";

/**
 * Getting a learner's photo ready to leave the browser: shrunk, re-encoded as a
 * JPEG, and nothing of the original file carried over. jsdom has no canvas, so
 * the canvas and the decoder are stand-ins; what is under test is what the
 * helper asks of them and what it does with the answer.
 */
describe("fitWithin", () => {
  it("shrinks the longest side to the limit and keeps the shape", () => {
    expect(fitWithin(4000, 3000, 1024)).toEqual({ width: 1024, height: 768 });
    expect(fitWithin(3000, 4000, 1024)).toEqual({ width: 768, height: 1024 });
  });

  it("never enlarges a photo that is already small", () => {
    expect(fitWithin(640, 480, 1024)).toEqual({ width: 640, height: 480 });
  });

  it("never rounds a side down to nothing", () => {
    expect(fitWithin(10000, 3, 1024)).toEqual({ width: 1024, height: 1 });
  });
});

const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);

interface FakeCanvas {
  width: number;
  height: number;
  ctx: { fillStyle: string; fillRect: ReturnType<typeof vi.fn>; drawImage: ReturnType<typeof vi.fn> };
  toBlob: ReturnType<typeof vi.fn>;
  /** The canvas size when it was encoded: it is zeroed straight after. */
  sizeAtEncode?: { width: number; height: number };
  getContext: () => FakeCanvas["ctx"];
}

let canvas: FakeCanvas;
let bitmap: { width: number; height: number; close: ReturnType<typeof vi.fn> };
let toBlobResult: Blob | null;

beforeEach(() => {
  toBlobResult = new Blob([JPEG_BYTES], { type: "image/jpeg" });
  const ctx = { fillStyle: "", fillRect: vi.fn(), drawImage: vi.fn() };
  canvas = {
    width: 0,
    height: 0,
    ctx,
    getContext: () => ctx,
    toBlob: vi.fn((cb: (b: Blob | null) => void) => {
      canvas.sizeAtEncode = { width: canvas.width, height: canvas.height };
      cb(toBlobResult);
    }),
  };
  const real = document.createElement.bind(document);
  vi.spyOn(document, "createElement").mockImplementation(((tag: string) =>
    tag === "canvas" ? (canvas as unknown as HTMLCanvasElement) : real(tag)) as typeof document.createElement);

  bitmap = { width: 4000, height: 3000, close: vi.fn() };
  vi.stubGlobal("createImageBitmap", vi.fn(async () => bitmap));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// A synthetic stand-in for a file: bytes that mean nothing, with a marker a
// careless "just send the file" implementation would leak through.
const aFile = (type = "image/jpeg") =>
  new File([new TextEncoder().encode("EXIFMARK-gps-0.0,0.0")], "p.jpg", { type });

describe("preparePhoto", () => {
  it("draws the photo onto a canvas whose longest side is at most 1024 and encodes a JPEG", async () => {
    const out = await preparePhoto(aFile());

    expect(canvas.sizeAtEncode).toEqual({ width: 1024, height: 768 });
    expect(canvas.ctx.drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 1024, 768);
    expect(canvas.toBlob.mock.calls[0][1]).toBe("image/jpeg");
    expect(out.mimeType).toBe("image/jpeg");
    expect(out.width).toBe(1024);
    expect(out.height).toBe(768);
    expect(bitmap.close).toHaveBeenCalled();
  });

  it("returns raw base64 of the canvas's JPEG, not of the file it was given", async () => {
    const out = await preparePhoto(aFile());

    const bytes = Uint8Array.from(atob(out.base64), (c) => c.charCodeAt(0));
    expect([...bytes.slice(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
    expect(out.base64.startsWith("data:")).toBe(false);
    // Nothing of the original's bytes (its EXIF, say) rides along.
    expect(atob(out.base64)).not.toContain("EXIFMARK");
    expect(out.blob.type).toBe("image/jpeg");
  });

  it("converts a PNG or a WebP to a JPEG: the canvas is encoded as image/jpeg whatever the file was", async () => {
    for (const type of ["image/png", "image/webp", "image/gif", "image/heic"]) {
      const out = await preparePhoto(aFile(type));
      expect(canvas.toBlob.mock.lastCall?.[1], type).toBe("image/jpeg");
      expect(out.mimeType, type).toBe("image/jpeg");
      expect(out.blob.type, type).toBe("image/jpeg");
      expect([...Uint8Array.from(atob(out.base64), (c) => c.charCodeAt(0)).slice(0, 3)], type).toEqual([0xff, 0xd8, 0xff]);
    }
  });

  it("without createImageBitmap, the <img> fallback still goes through the canvas and uploads a JPEG, never the file", async () => {
    vi.stubGlobal("createImageBitmap", undefined);
    const drawn: unknown[] = [];
    canvas.ctx.drawImage.mockImplementation((source: unknown) => drawn.push(source));
    vi.stubGlobal(
      "Image",
      class {
        naturalWidth = 2000;
        naturalHeight = 1000;
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        set src(_value: string) {
          queueMicrotask(() => this.onload?.());
        }
      },
    );
    const urlApi = URL as unknown as Record<string, unknown>;
    const saved = { create: urlApi.createObjectURL, revoke: urlApi.revokeObjectURL };
    urlApi.createObjectURL = vi.fn(() => "blob:x");
    urlApi.revokeObjectURL = vi.fn();
    let out: Awaited<ReturnType<typeof preparePhoto>>;
    try {
      out = await preparePhoto(aFile("image/png"));
    } finally {
      urlApi.createObjectURL = saved.create;
      urlApi.revokeObjectURL = saved.revoke;
    }

    expect(drawn).toHaveLength(1);
    expect(canvas.toBlob.mock.calls[0][1]).toBe("image/jpeg");
    expect(out.mimeType).toBe("image/jpeg");
    expect(atob(out.base64)).not.toContain("EXIFMARK");
    expect([out.width, out.height]).toEqual([1024, 512]);
  });

  it("paints the canvas white first, so a transparent PNG does not turn black", async () => {
    await preparePhoto(aFile("image/png"));
    expect(canvas.ctx.fillStyle).toBe("#ffffff");
    const fill = canvas.ctx.fillRect.mock.invocationCallOrder[0];
    const draw = canvas.ctx.drawImage.mock.invocationCallOrder[0];
    expect(fill).toBeLessThan(draw);
  });

  it("does not enlarge a small photo", async () => {
    bitmap.width = 400;
    bitmap.height = 300;
    const out = await preparePhoto(aFile());
    expect([out.width, out.height]).toEqual([400, 300]);
  });

  it("refuses a file that is not an image before decoding it", async () => {
    const failure = await preparePhoto(new File(["x"], "n.txt", { type: "text/plain" })).catch((e) => e);
    expect(failure).toBeInstanceOf(PhotoError);
    expect(failure.kind).toBe("not_image");
    expect(createImageBitmap).not.toHaveBeenCalled();
  });

  it("reports a photo the browser cannot decode as unreadable", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn(async () => {
      throw new Error("nope");
    }));
    // The <img> fallback fails too; jsdom would never fire its load event.
    vi.stubGlobal(
      "Image",
      class {
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        set src(_value: string) {
          queueMicrotask(() => this.onerror?.());
        }
      },
    );
    const failure = await preparePhoto(aFile()).catch((e) => e);
    expect(failure).toBeInstanceOf(PhotoError);
    expect(failure.kind).toBe("unreadable");
  });

  it("reports an encode that yields nothing as unreadable", async () => {
    toBlobResult = null;
    const failure = await preparePhoto(aFile()).catch((e) => e);
    expect(failure.kind).toBe("unreadable");
  });

  it("lets go of the canvas once the photo is encoded (iOS Safari keeps canvas memory)", async () => {
    await preparePhoto(aFile());
    expect(canvas.width).toBe(0);
    expect(canvas.height).toBe(0);
  });

  it("lets go of the canvas when the encode fails or the result is refused", async () => {
    toBlobResult = null;
    await preparePhoto(aFile()).catch(() => {});
    expect(canvas.width).toBe(0);
    expect(canvas.height).toBe(0);

    canvas.width = 5;
    canvas.height = 5;
    toBlobResult = new Blob([new Uint8Array(MAX_UPLOAD_BYTES + 1)], { type: "image/jpeg" });
    await preparePhoto(aFile()).catch(() => {});
    expect(canvas.width).toBe(0);
    expect(canvas.height).toBe(0);
  });

  it("refuses a result over the size the function accepts", async () => {
    toBlobResult = new Blob([new Uint8Array(MAX_UPLOAD_BYTES + 1)], { type: "image/jpeg" });
    const failure = await preparePhoto(aFile()).catch((e) => e);
    expect(failure.kind).toBe("too_large");
  });
});
