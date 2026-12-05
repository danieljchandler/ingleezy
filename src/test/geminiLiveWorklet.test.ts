import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CAPTURE_PROCESSOR_NAME, CAPTURE_WORKLET_URL } from "@/lib/geminiLiveAudio";

/**
 * The Gemini Live mic capture loads a static AudioWorklet from `public/`. The
 * unit tests fake `audioWorklet.addModule`, so nothing else notices when the
 * file is missing; in the browser every Gemini call would fail at start. (It
 * was missing from the first cut of the port.)
 */
describe("the Gemini capture worklet", () => {
  const file = join(process.cwd(), "public", CAPTURE_WORKLET_URL.replace(/^\//, ""));

  it("is shipped in public/ at the URL the capture loads", () => {
    expect(existsSync(file), file).toBe(true);
  });

  it("registers the processor name the capture node asks for", () => {
    const source = readFileSync(file, "utf8");
    expect(source).toContain(`registerProcessor("${CAPTURE_PROCESSOR_NAME}"`);
  });
});
