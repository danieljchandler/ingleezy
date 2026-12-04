import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { optionalColumns, sendWithOptionalColumns } from "./reviewOptionalColumns";

const KEY = "ingleezy:test-optional-cols";

beforeEach(() => localStorage.clear());
afterEach(() => localStorage.clear());

describe("reviewOptionalColumns", () => {
  it("strips configured columns and remembers missing errors for a day", async () => {
    const cols = optionalColumns(KEY, ["extra_a", "extra_b"]);
    expect(cols.available(1000)).toBe(true);
    expect(cols.strip({ id: 1, extra_a: "x", extra_b: 2 })).toEqual({ id: 1 });

    expect(cols.isMissing({ code: "PGRST204", message: "Could not find extra_a" })).toBe(true);
    expect(cols.isMissing({ code: "42703", message: "column extra_b does not exist" })).toBe(true);
    expect(cols.isMissing({ code: "42703", message: "column unrelated does not exist" })).toBe(false);

    const send = vi
      .fn()
      .mockResolvedValueOnce({ error: { code: "PGRST204", message: "Could not find extra_a" } })
      .mockResolvedValueOnce({ error: null });

    const res = await sendWithOptionalColumns(cols, { id: 1, extra_a: "x" }, send);
    expect(res.error).toBeNull();
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenNthCalledWith(2, { id: 1 });
    expect(cols.available(Date.now())).toBe(false);

    cols.resetForTests();
    localStorage.clear();
    expect(cols.available(Date.now())).toBe(true);

    expect(cols.isMissing(null)).toBe(false);
    expect(cols.isMissing({ code: "23505", message: "extra_a" })).toBe(false);
    expect(cols.isMissing({ code: "42703", message: undefined })).toBe(false);

    // Non-missing error passes straight through without calling fallback
    const okSend = vi.fn().mockResolvedValueOnce({ error: { code: "23505", message: "dup" } });
    const passRes = await sendWithOptionalColumns(cols, { id: 1, extra_a: "x" }, okSend);
    expect(passRes.error?.code).toBe("23505");
    expect(okSend).toHaveBeenCalledTimes(1);

    // Storage failure branches
    const getSpy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const setSpy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const blocked = optionalColumns(KEY, ["extra_a"]);
    expect(blocked.available(Date.now())).toBe(true);
    blocked.markMissing(1000);
    expect(blocked.available(1500)).toBe(false);
    getSpy.mockRestore();
    setSpy.mockRestore();
  });
});
