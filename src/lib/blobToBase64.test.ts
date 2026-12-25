import { describe, expect, it } from "vitest";
import { blobToBase64 } from "./blobToBase64";

describe("blobToBase64", () => {
  it("hands back every byte and nothing of the data URL", async () => {
    const bytes = Uint8Array.from({ length: 20_000 }, (_, i) => i % 256);
    const back = atob(await blobToBase64(new Blob([bytes], { type: "audio/webm;codecs=opus" })));
    expect(back).toHaveLength(20_000);
    expect(back.charCodeAt(19_999)).toBe(19_999 % 256);
  });
});
