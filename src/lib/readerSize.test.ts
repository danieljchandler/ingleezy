import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { loadReaderSize, nextReaderSize, saveReaderSize, useReaderSize } from "./readerSize";

afterEach(() => localStorage.clear());

describe("reader size", () => {
  it("starts normal, and ignores a stored value it does not know", () => {
    expect(loadReaderSize()).toBe("normal");
    localStorage.setItem("ingleezy:reader-size", "huge");
    expect(loadReaderSize()).toBe("normal");
  });

  it("steps up and comes back round", () => {
    expect(nextReaderSize("normal")).toBe("large");
    expect(nextReaderSize(nextReaderSize("large"))).toBe("normal");
  });

  it("changes every open reader at once and is remembered", () => {
    const one = renderHook(() => useReaderSize());
    const two = renderHook(() => useReaderSize());
    const before = one.result.current.className;
    act(() => saveReaderSize("large"));
    expect(one.result.current.size).toBe("large");
    expect(two.result.current.className).toBe(one.result.current.className);
    expect(one.result.current.className).not.toBe(before);
    expect(loadReaderSize()).toBe("large");
  });
});
