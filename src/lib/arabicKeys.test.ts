import { describe, expect, it } from "vitest";
import { englishFromArabicKeys } from "./arabicKeys";

describe("englishFromArabicKeys", () => {
  it.each([
    ["اثممخ", "hello"],
    ["لاخخن", "book"],
    ["فاثغ شقث", "they are"],
    ["ىهلاف", "night"],
    ["فاخعلاف", "thought"],
    ["تخلا", "job"],
    ["اهلا", "high"],
    ["حخسسهلامث", "possible"],
    ["يخى'ف", "don't"],
  ])("reads %s as %s", (typed, meant) => {
    expect(englishFromArabicKeys(typed)).toBe(meant);
  });

  it("leaves English, mixed text, numbers and marked Arabic alone", () => {
    for (const text of ["hello", "hello مرحبا", "12", "", "مَرحبا"]) expect(englishFromArabicKeys(text)).toBeNull();
  });
});
