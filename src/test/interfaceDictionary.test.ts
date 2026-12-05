import { describe, it, expect } from "vitest";
import dict from "@/lib/i18n/en.json";
import { missingEntries } from "../../scripts/i18n-strings.mjs";

const entries = Object.entries(dict as Record<string, string | null>);

describe("English interface dictionary (src/lib/i18n/en.json)", () => {
  it("has an English entry for every Arabic string in src/", () => {
    const missing = missingEntries(dict as Record<string, string | null>);
    // Fix: run `node scripts/i18n-strings.mjs --add-todo` and fill in the TODOs
    // (or set null for Arabic that should stay Arabic in English mode).
    expect(missing.map(([key, file]) => `${file}: ${key}`)).toEqual([]);
  });

  it("has no unfinished TODO translations", () => {
    expect(entries.filter(([, en]) => en === "TODO").map(([ar]) => ar)).toEqual([]);
  });

  it("keeps every {placeholder} of a template in its English", () => {
    // `{0#day|days}` (a pluralised count) counts as {0}.
    const placeholders = (s: string) => (s.match(/\{\d+(?=[}#])/g) ?? []).sort().join();
    const broken = entries.filter(([ar, en]) => en !== null && placeholders(ar) !== placeholders(en));
    expect(broken).toEqual([]);
  });

  it("has English values that are actually English", () => {
    // Arabic letters quoted inside an English sentence are fine (the sound
    // lessons compare English sounds to them); an untranslated value is not.
    const mostlyArabic = (s: string) => {
      const arabic = (s.match(/[\u0600-\u06FF]/g) ?? []).length;
      const latin = (s.match(/[A-Za-z]/g) ?? []).length;
      return arabic > latin;
    };
    expect(entries.filter(([, en]) => en !== null && mostlyArabic(en)).map(([ar]) => ar)).toEqual([]);
  });
});
