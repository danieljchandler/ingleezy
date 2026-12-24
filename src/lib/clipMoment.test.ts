import { describe, expect, it } from "vitest";
import { isAlreadySaved, lineIndexAtMs, momentFields, momentHref, parseStartParam } from "./clipMoment";

const video = { id: "v1", title: "The long drive home" };

describe("momentFields", () => {
  it("keeps the clip, the span and the title", () => {
    expect(momentFields(video, 4000.4, 7000)).toEqual({
      moment_video_id: "v1",
      moment_start_ms: 4000,
      moment_end_ms: 7000,
      moment_title: "The long drive home",
    });
  });

  it.each([
    ["no video", null, 0, 1000],
    ["no start", video, undefined, 1000],
    ["no end", video, 0, undefined],
    ["a span that ends where it starts", video, 1000, 1000],
    ["a span of no length once rounded", video, 1000.1, 1000.4],
    ["a negative start", video, -5, 1000],
  ])("writes nothing for %s", (_, v, start, end) => {
    expect(momentFields(v, start, end)).toEqual({});
  });
});

describe("?t=", () => {
  it("round-trips a moment into the line it came from", () => {
    const ms = 4030;
    const back = parseStartParam(new URLSearchParams(momentHref("v1", ms).split("?")[1]).get("t"));
    expect(back).toBe(4100);
    expect(lineIndexAtMs([{ startMs: 1000 }, { startMs: 4030 }, { startMs: 7000 }], back!)).toBe(1);
  });

  it.each(["", "abc", "-4", "1:20", null, undefined])("ignores %s", (value) => {
    expect(parseStartParam(value)).toBeNull();
  });
});

describe("lineIndexAtMs", () => {
  it("opens on the first line before any has begun, and on none when there are none", () => {
    expect(lineIndexAtMs([{ startMs: 1000 }], 0)).toBe(0);
    expect(lineIndexAtMs([], 0)).toBe(-1);
  });
});

describe("isAlreadySaved", () => {
  it("knows the database's code and the hooks' own message, and nothing else", () => {
    expect(isAlreadySaved({ code: "23505" })).toBe(true);
    expect(isAlreadySaved(new Error("هذه الكلمة موجودة بالفعل في مفرداتك"))).toBe(true);
    expect(isAlreadySaved(new Error("Failed to fetch"))).toBe(false);
    expect(isAlreadySaved(null)).toBe(false);
  });
});
