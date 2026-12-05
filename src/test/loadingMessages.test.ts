import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, it, expect } from "vitest";
import {
  LOADING_DECKS,
  arabicCompanionFor,
  getDeck,
  type LoadingTask,
} from "@/data/loadingMessages";

const TASKS: LoadingTask[] = [
  "passage",
  "story",
  "episode",
  "episodeAudio",
  "transcribeAnalysis",
  "pronunciation",
  "grammarDrill",
  "scrape",
  "analyze",
  "quiz",
  "image",
  "generic",
];

const ARABIC = /[؀-ۿ]/;
const HARAKAT = /[ً-ْ]/;
const LATIN = /[A-Za-z]/;

describe("loading message decks", () => {
  it("covers every task, with no strays", () => {
    expect(Object.keys(LOADING_DECKS).sort()).toEqual([...TASKS].sort());
  });

  it.each(TASKS)("%s is a usable deck", (task) => {
    const deck = LOADING_DECKS[task];
    expect(deck.length).toBeGreaterThan(0);
    for (const m of deck) {
      expect(m.ar.trim()).not.toBe("");
      expect(m.en.trim()).not.toBe("");
      expect(m.ar).toMatch(ARABIC);
      expect(m.ar).not.toMatch(LATIN);
      expect(m.en).not.toMatch(ARABIC);
    }
  });

  // These strings are chrome, not study material — see the file header.
  it.each(TASKS)("%s carries no harakat", (task) => {
    for (const m of LOADING_DECKS[task]) {
      expect(m.ar).not.toMatch(HARAKAT);
    }
  });

  it.each(TASKS)("%s does not repeat itself", (task) => {
    const deck = LOADING_DECKS[task];
    expect(new Set(deck.map((m) => m.en)).size).toBe(deck.length);
    expect(new Set(deck.map((m) => m.ar)).size).toBe(deck.length);
  });

  // Long lines wrap badly at 360px, and the rotation gives you ~4 seconds.
  it.each(TASKS)("%s stays short enough to read", (task) => {
    for (const m of LOADING_DECKS[task]) {
      expect(m.ar.split(/\s+/).length).toBeLessThanOrEqual(6);
      expect(m.en.length).toBeLessThanOrEqual(60);
    }
  });
});

describe("getDeck", () => {
  it("returns the matching deck", () => {
    expect(getDeck("passage")).toBe(LOADING_DECKS.passage);
  });

  it("falls back to generic for an unknown task", () => {
    expect(getDeck("nope" as LoadingTask)).toBe(LOADING_DECKS.generic);
  });
});

describe("arabicCompanionFor", () => {
  it("matches the tutor upload stage labels", () => {
    expect(arabicCompanionFor("Uploading audio…")).toBe("نرفع التسجيل");
    expect(arabicCompanionFor("Transcribing audio…")).toBe("نفرغ الكلام");
    expect(arabicCompanionFor("Saving flashcards…")).toBe("نحفظ البطاقات");
  });

  it("matches the dynamic image label by prefix", () => {
    expect(arabicCompanionFor("Generating images (3 of 12)…")).toBe(
      "الرسام يرسم",
    );
  });

  it("falls back rather than returning nothing", () => {
    const fallback = arabicCompanionFor("Something entirely new");
    expect(fallback).toMatch(ARABIC);
  });
});

/**
 * Shared-chrome register guard (D2): chrome and metadata use simple MSA,
 * never Gulf/Egyptian colloquial tells or Gulf heritage motifs.
 */
describe("shared chrome MSA register", () => {
  const CHROME_FILES = [
    "src/lib/strings.ts",
    "src/data/loadingMessages.ts",
    "src/lib/pageHints.ts",
    "index.html",
  ] as const;

  // Bounded by Arabic letter boundaries rather than ASCII `\b` (which ignores Arabic).
  const COLLOQUIAL_TELLS: readonly string[] = [
    "وش",
    "ايش",
    "إيش",
    "ما فيه",
    "مافي",
    "مافيش",
    "مفيش",
    "يلا",
    "يلّا",
    "الحين",
    "دقايق",
    "بكرة",
    "بكره",
    "عشان",
    "لسه",
    "لسا",
    "شوي",
    "شوية",
    "زين",
    "خوش",
    "شلون",
    "ابغى",
    "أبغى",
    "ابي",
    "أبي",
    "ودي",
    "ورّني",
    "ورني",
    "ورّهم",
    "ورهم",
    "خبّرنا",
    "خبرنا",
    "خلّصت",
    "خلصت",
    "نخلص",
    "خلّنا",
    "خلنا",
    "لا تخلّها",
    "تخلّها",
    "تخلّي",
    "شغالين",
    "شغال",
    "مين",
    "ايه",
    "إيه",
    "كده",
    "برضه",
    "برضو",
    "بتتكلمه",
    "بتقول",
    "بيمرّ",
    "بيمر",
    "اللي",
    "اتعلم",
    "جاوب",
    "كمّل",
    "نزوق",
    "نحط",
    "نجيب",
    "ندور",
    "نقرا",
    "البوست",
    "بوست",
    "الدلة",
    "السدو",
    "المجلس",
    "الحركات",
    "عنده",
    "عندك",
    "كلمة وحدة",
    "خطوة وحدة",
    "ما قدرنا",
    "صار خطأ",
    "على السكة",
    "نكسرها",
    "جاية",
    "بس",
    "مرة ثانية",
    // Added in step 6b.
    "هذي",
    "ليش",
    "عطني",
    "تبي",
    "دوس",
    "شوف",
    "تشوف",
    "شفت",
    "شي",
    "مو",
    "بعدين",
    "لين",
    "خلص",
    "خلصت",
    "خلصنا",
    "انحذفت",
    "حفظناها",
    "دوّر",
    "ندوّر",
    "نسوّي",
    "وين",
    "إزاي",
    "ازاي",
    "إمتى",
    "امتى",
    "عايز",
    "تلقاها",
    "يوديك",
    "إحنا",
    "احنا",
    "إنت",
    "المايك",
    "بالإنجليزي",
    "بالعربي",
    "هالأسبوع",
    "الجاي",
    "الجاية",
  ];

  function stripComments(src: string, file: string): string {
    if (file.endsWith(".html")) {
      return src.replace(/<!--[\s\S]*?-->/g, "");
    }
    return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  }

  function findTells(text: string): string[] {
    return COLLOQUIAL_TELLS.filter((tell) => {
      const escaped = tell.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(`(?<![\\u0600-\\u06FF])${escaped}(?![\\u0600-\\u06FF])`);
      return re.test(text);
    });
  }

  /**
   * Step 6b: the same guard over every page and component. Admin screens are
   * left out (they list dialect words as data), and so are tests.
   */
  const ALLOWED: Record<string, readonly string[]> = {
    // "الحركات" here means vowel marks (harakat), which is plain MSA.
    "src/components/settings/DisplayPrefsEditor.tsx": ["الحركات"],
  };

  function walk(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) return name === "admin" ? [] : walk(full);
      return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
    });
  }

  const UI_FILES = ["src/pages", "src/components"]
    .flatMap((d) => walk(join(process.cwd(), d)))
    .map((f) => relative(process.cwd(), f).split("\\").join("/"))
    .filter((f) => !/Admin/.test(f))
    .sort();

  it("scans the page and component files", () => {
    expect(UI_FILES.length).toBeGreaterThan(100);
  });

  it.each(UI_FILES)("%s contains no Gulf/Egyptian colloquial tells", (relPath) => {
    const raw = readFileSync(join(process.cwd(), relPath), "utf8");
    const allowed = ALLOWED[relPath] ?? [];
    const hits = findTells(stripComments(raw, relPath)).filter((t) => !allowed.includes(t));
    expect(hits).toEqual([]);
  });

  it.each(CHROME_FILES)("%s contains no Gulf/Egyptian colloquial tells", (relPath) => {
    const raw = readFileSync(join(process.cwd(), relPath), "utf8");
    const text = stripComments(raw, relPath);
    const hits = COLLOQUIAL_TELLS.filter((tell) => {
      const escaped = tell.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(`(?<![\\u0600-\\u06FF])${escaped}(?![\\u0600-\\u06FF])`);
      return re.test(text);
    });
    expect(hits).toEqual([]);
  });
});
