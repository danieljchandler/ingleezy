import type { Page } from "@playwright/test";

const RATE = 8000;

/** `ms` of silence as a 16-bit mono WAV: something a media element can really load, play and seek. */
function silentWav(ms: number): Buffer {
  const size = Math.round((RATE * ms) / 1000) * 2;
  const wav = Buffer.alloc(44 + size);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + size, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(RATE, 24);
  wav.writeUInt32LE(RATE * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(size, 40);
  return wav;
}

/**
 * Give clips a stored copy of their sound, the way `video-audio` holds one in
 * production. The in-memory backend keeps no bytes, so the signed link and the
 * file behind it are both answered here, ranges included: without those a
 * browser will not seek.
 */
export async function serveClipAudio(page: Page, { ms = 12_000 }: { ms?: number } = {}): Promise<void> {
  const wav = silentWav(ms);
  await page.route(/\/storage\/v1\/object\/sign\/video-audio\//, (route) => {
    const key = new URL(route.request().url()).pathname.split("/object/sign/")[1];
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" },
      body: JSON.stringify({ signedURL: `/object/public/${key}?token=fixture` }),
    });
  });
  await page.route(/\/storage\/v1\/object\/public\/video-audio\//, (route) => {
    const range = /bytes=(\d+)-(\d*)/.exec(route.request().headers()["range"] ?? "");
    const start = range ? Number(range[1]) : 0;
    const end = range?.[2] ? Math.min(Number(range[2]), wav.length - 1) : wav.length - 1;
    return route.fulfill({
      status: range ? 206 : 200,
      headers: {
        "content-type": "audio/wav",
        "accept-ranges": "bytes",
        "access-control-allow-origin": "*",
        ...(range ? { "content-range": `bytes ${start}-${end}/${wav.length}` } : {}),
      },
      body: wav.subarray(start, end + 1),
    });
  });
}
