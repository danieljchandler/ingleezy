import { afterEach, describe, expect, it, vi } from "vitest";
import { shareLink } from "./shareLink";

const link = { title: "Ordering coffee", url: "https://example.test/discover/1" };
const browser = (share: unknown, writeText = vi.fn().mockResolvedValue(undefined)) => {
  vi.stubGlobal("navigator", { share, clipboard: { writeText } });
  return writeText;
};
afterEach(() => vi.unstubAllGlobals());

describe("shareLink", () => {
  it("opens the share sheet when there is one", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    const writeText = browser(share);
    expect(await shareLink(link)).toBe("shared");
    expect(share).toHaveBeenCalledWith(link);
    expect(writeText).not.toHaveBeenCalled();
  });
  it("copies nothing when the learner closes the sheet", async () => {
    const writeText = browser(vi.fn().mockRejectedValue(new DOMException("no", "AbortError")));
    expect(await shareLink(link)).toBe("dismissed");
    expect(writeText).not.toHaveBeenCalled();
  });
  it("copies the link when there is no sheet, or it will not open", async () => {
    for (const share of [undefined, vi.fn().mockRejectedValue(new DOMException("no", "NotAllowedError"))]) {
      const writeText = browser(share);
      expect(await shareLink(link)).toBe("copied");
      expect(writeText).toHaveBeenCalledWith(link.url);
    }
  });
  it("says so when neither works", async () => {
    browser(undefined, vi.fn().mockRejectedValue(new Error("blocked")));
    expect(await shareLink(link)).toBe("failed");
  });
});
