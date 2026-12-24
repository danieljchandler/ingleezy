import { expect, test, type Page } from "./support/fixtures";
import { aProfile, aUserXp } from "../src/test/support/factories";
import type { SupabaseBackend } from "../src/test/support/server/handler";

/**
 * Reading Practice — a generated passage plus a comprehension quiz.
 *
 * The only page that prefers hand-published content over generation: it looks
 * for an approved `reading_passages` row matching the difficulty and dialect
 * first, and generates only when there is none. That ordering is what keeps
 * editorial passages in circulation, and it is invisible from the UI — a broken
 * lookup just means everyone gets generated text and nobody notices the library
 * is being ignored.
 *
 * The generation call is also the app's longest wait, with a silent single
 * retry behind it, so a first failure has to be recovered from rather than
 * surfaced.
 */

const TODAY_KEY = () => {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `today.completed.${now.getFullYear()}-${month}-${day}`;
};

const completedToday = async (page: Page) =>
  JSON.parse(
    (await page.evaluate((key) => window.localStorage.getItem(key), TODAY_KEY())) ?? "[]",
  ) as string[];

const PASSAGE = {
  title: "At the cafe",
  titleArabic: "في المقهى",
  lines: [
    { english: "I went to the cafe in the morning.", arabic: "رحت المقهى الصبح.", literal: "أنا رحت إلى الـ مقهى في الـ صبح." },
    { english: "I ordered a coffee.", arabic: "طلبت قهوة.", literal: "أنا طلبت قهوة." },
  ],
  vocabulary: [{ english: "cafe", arabic: "مقهى" }],
  questions: [
    {
      question: "Where did the writer go?",
      questionArabic: "وين راح الكاتب؟",
      options: [
        { text: "To the cafe", textArabic: "للمقهى", correct: true },
        { text: "To the market", textArabic: "للسوق", correct: false },
      ],
    },
    {
      question: "What did they order?",
      questionArabic: "شنو طلبوا؟",
      options: [
        { text: "Coffee", textArabic: "قهوة", correct: true },
        { text: "Tea", textArabic: "شاي", correct: false },
      ],
    },
  ],
};

/**
 * A published passage row, as the editorial library holds one.
 *
 * Deliberately has no per-line breakdown here: an editorial row may store the
 * passage as one block of English, so the page splits it on sentence
 * boundaries itself and pairs the `passage_arabic` scaffold (when the row
 * carries one) by position. The tap-to-translate reading view is built out of
 * those lines, which makes the split load-bearing for every editorial passage
 * — see "breaks a library passage into lines" below. A row whose `lines` were
 * authored skips the split entirely.
 */
const aPublishedPassage = (over: Record<string, unknown> = {}) => ({
  id: "dddddddd-0000-4000-8000-000000000001",
  title: "From the library",
  title_arabic: null,
  passage: "I read a book yesterday. It was enjoyable.",
  passage_arabic: null,
  lines: null,
  title_english: "From the library",
  passage_english: "I read a book yesterday. It was enjoyable.",
  vocabulary: [{ english: "book", arabic: "كتاب" }],
  questions: [
    {
      question: "What did they read?",
      questionArabic: "شنو قرأوا؟",
      options: [
        { text: "A book", textArabic: "كتاب", correct: true },
        { text: "A letter", textArabic: "رسالة", correct: false },
      ],
    },
  ],
  difficulty: "beginner",
  dialect: "Gulf",
  status: "published",
  created_at: new Date().toISOString(),
  ...over,
});

function stubPassage(backend: SupabaseBackend, passage: unknown = PASSAGE) {
  backend.stubFunction("reading-passage", { passage });
}

/** Walk from the hub to a generated passage at the given level. */
async function readAt(page: Page, level: RegExp = /مبتدئ/) {
  await page.getByText("اقرأ نصاً").click();
  await page.getByRole("button", { name: level }).click();
}

test.describe("choosing what to read", () => {
  test.beforeEach(async ({ signInAs, backend, db }) => {
    await signInAs("free");
    db.seed("profiles", [aProfile()]);
    db.seed("reading_passages", []);
    db.seed("user_xp", [aUserXp()]);
    stubPassage(backend);
  });

  test("offers a passage or a question", async ({ page }) => {
    await page.goto("/reading");

    await expect(page.getByRole("heading", { name: /تمرين القراءة/ })).toBeVisible();
    await expect(page.getByText("اقرأ نصاً")).toBeVisible();
  });

  test("asks for a difficulty before generating anything", async ({ page, backend }) => {
    await page.goto("/reading");
    await page.getByText("اقرأ نصاً").click();

    await expect(page.getByRole("heading", { name: /اقرأ نصاً/ })).toBeVisible();
    // Generation is the longest and most expensive call in the app; firing it
    // before the learner has chosen would waste one on every visit.
    expect(backend.callsTo("reading-passage")).toHaveLength(0);
  });

  test("generates at the difficulty chosen, in the active dialect", async ({ page, backend }) => {
    await page.goto("/reading");
    await readAt(page, /متقدّم/);

    await expect(page.getByRole("heading", { name: "At the cafe" })).toBeVisible();
    expect(backend.lastCallTo("reading-passage")?.body).toMatchObject({
      difficulty: "advanced",
      dialect: "Gulf",
    });
  });

  test("passes a scenario the learner described", async ({ page, backend }) => {
    await page.goto("/reading");
    await page.getByText("اقرأ نصاً").click();
    await page.getByLabel(/صف الموقف/).fill("ordering coffee at a café");
    await page.getByRole("button", { name: /مبتدئ/ }).click();

    await expect(page.getByRole("heading", { name: "At the cafe" })).toBeVisible();
    // The scenario is the one lever a learner has over what they read.
    expect(backend.lastCallTo("reading-passage")?.body).toMatchObject({
      topic: "ordering coffee at a café",
    });
  });

  test("omits an empty scenario rather than sending a blank string", async ({ page, backend }) => {
    await page.goto("/reading");
    await page.getByText("اقرأ نصاً").click();
    await page.getByLabel(/صف الموقف/).fill("   ");
    await page.getByRole("button", { name: /مبتدئ/ }).click();

    await expect(page.getByRole("heading", { name: "At the cafe" })).toBeVisible();
    // An empty topic string reaches the prompt as an instruction to write about
    // nothing in particular, which is not the same as no instruction.
    expect(backend.lastCallTo("reading-passage")?.body).not.toHaveProperty("topic");
  });
});

test.describe("preferring the editorial library", () => {
  test.beforeEach(async ({ signInAs, db, backend }) => {
    await signInAs("free");
    db.seed("profiles", [aProfile()]);
    db.seed("user_xp", [aUserXp()]);
    stubPassage(backend);
  });

  test("uses a published passage instead of generating one", async ({ page, db, backend }) => {
    db.seed("reading_passages", [aPublishedPassage()]);

    await page.goto("/reading");
    await readAt(page);

    // Editorial passages are hand-checked; generating over them wastes the
    // review effort and costs a model call for a worse result.
    await expect(page.getByRole("heading", { name: "From the library" })).toBeVisible();
    expect(backend.callsTo("reading-passage")).toHaveLength(0);
  });

  test("breaks a library passage into lines", async ({ page, db }) => {
    db.seed("reading_passages", [aPublishedPassage()]);

    await page.goto("/reading");
    await readAt(page);
    await expect(page.getByRole("heading", { name: "From the library" })).toBeVisible();

    // The stored row is one block of text; the reading view is per-line, with
    // every word its own tappable span.
    await expect(page.getByRole("button", { name: "read" })).toBeVisible();
    await expect(page.getByRole("button", { name: "enjoyable." })).toBeVisible();
  });

  test("pairs a library passage's Arabic scaffold by sentence position", async ({ page, db }) => {
    db.seed("reading_passages", [
      aPublishedPassage({
        passage_arabic: "قريت كتاب أمس. كان ممتع.",
      }),
    ]);

    await page.goto("/reading");
    await readAt(page);
    await expect(page.getByRole("heading", { name: "From the library" })).toBeVisible();

    // The scaffold sits behind each line's eye toggle, exactly as it does for
    // a generated passage.
    await expect(page.getByText("قريت كتاب أمس.")).not.toBeVisible();
    await page.locator("button:has(svg.lucide-eye)").first().click();
    await expect(page.getByText("قريت كتاب أمس.")).toBeVisible();

    await page.locator("button:has(svg.lucide-eye)").first().click();
    await expect(page.getByText("كان ممتع.")).toBeVisible();
  });

  test("uses a library passage's authored lines over the splitter", async ({ page, db }) => {
    db.seed("reading_passages", [
      aPublishedPassage({
        lines: [
          {
            english: "I read a whole book in one evening.",
            arabic: "قريت كتاب كامل في ليلة وحدة.",
            literal: "أنا قريت كتاب كامل في وحدة ليلة.",
          },
        ],
      }),
    ]);

    await page.goto("/reading");
    await readAt(page);
    await expect(page.getByRole("heading", { name: "From the library" })).toBeVisible();

    // The authored split wins over the sentence splitter — including its
    // literal gloss, which the splitter can never produce.
    await expect(page.getByRole("button", { name: "evening." })).toBeVisible();
    await page.locator("button:has(svg.lucide-eye)").first().click();
    await expect(page.getByText("قريت كتاب كامل في ليلة وحدة.")).toBeVisible();
    await expect(page.getByText("أنا قريت كتاب كامل في وحدة ليلة.")).toBeVisible();
  });

  test("ignores a draft passage", async ({ page, db, backend }) => {
    db.seed("reading_passages", [aPublishedPassage({ status: "draft" })]);

    await page.goto("/reading");
    await readAt(page);

    // A draft is unreviewed. Serving it would put unchecked Arabic in front of
    // a learner with no way for an editor to tell.
    await expect(page.getByRole("heading", { name: "At the cafe" })).toBeVisible();
    expect(backend.callsTo("reading-passage")).toHaveLength(1);
  });

  test("ignores a published passage at another difficulty", async ({ page, db, backend }) => {
    db.seed("reading_passages", [aPublishedPassage({ difficulty: "advanced" })]);

    await page.goto("/reading");
    await readAt(page, /مبتدئ/);

    await expect(page.getByRole("heading", { name: "At the cafe" })).toBeVisible();
    expect(backend.callsTo("reading-passage")).toHaveLength(1);
  });

  test("ignores a published passage in another dialect", async ({ page, db, backend }) => {
    db.seed("reading_passages", [aPublishedPassage({ dialect: "Egyptian" })]);

    await page.goto("/reading");
    await readAt(page);

    // A Gulf learner reading Egyptian text is being taught the wrong dialect,
    // which is the one thing this app exists to avoid.
    await expect(page.getByRole("heading", { name: "At the cafe" })).toBeVisible();
    expect(backend.callsTo("reading-passage")).toHaveLength(1);
  });

  test("generates when the library lookup fails", async ({
    page,
    db,
    backend,
    expectConsoleErrors,
  }) => {
    expectConsoleErrors([/Published-passage lookup failed/]);
    db.seed("reading_passages", [aPublishedPassage()]);
    db.failAlways("reading_passages", 500);

    await page.goto("/reading");
    await readAt(page);

    // The library is a shortcut, not a dependency — a failure there must not
    // cost the learner their passage.
    await expect(page.getByRole("heading", { name: "At the cafe" })).toBeVisible();
    expect(backend.callsTo("reading-passage")).toHaveLength(1);
  });
});

test.describe("reading the passage", () => {
  test.beforeEach(async ({ signInAs, db, backend }) => {
    await signInAs("free");
    db.seed("profiles", [aProfile()]);
    db.seed("reading_passages", []);
    db.seed("user_xp", [aUserXp()]);
    db.seed("user_vocabulary", []);
    stubPassage(backend);
    backend.stubFunction("word-enrichment", {
      definition: "cafe",
      root: "ق ه و",
      transliteration: "maqha",
      uses: [],
    });
  });

  test("shows the English and keeps the Arabic scaffold behind a switch", async ({ page }) => {
    await page.goto("/reading");
    await readAt(page);

    await expect(page.getByRole("heading", { name: "At the cafe" })).toBeVisible();
    await expect(page.getByText("في المقهى")).toHaveCount(0);

    await page.getByRole("switch").first().click();
    await expect(page.getByText("في المقهى")).toBeVisible();
  });

  test("lists the key vocabulary", async ({ page }) => {
    await page.goto("/reading");
    await readAt(page);

    // Scoped to the list: the word also appears inside the passage itself as a
    // tappable <button>, where it is a lookup target rather than a save control.
    await expect(page.getByRole("region", { name: "كلمات مهمة" }).getByRole("button", { name: "cafe" })).toBeVisible();
  });

  test("saves a key word straight to My Words", async ({ page, db }) => {
    await page.goto("/reading");
    await readAt(page);
    const badge = page.getByRole("region", { name: "كلمات مهمة" }).getByRole("button", { name: "cafe" });
    await expect(badge).toBeVisible();

    await badge.click();

    await expect.poll(() => db.rows("user_vocabulary").length, { timeout: 10_000 }).toBe(1);
    expect(db.rows("user_vocabulary")[0].word_english).toBe("cafe");
  });
});

test.describe("a reader's own tools", () => {
  test.beforeEach(async ({ signInAs, db, backend }) => {
    await signInAs("free");
    db.seed("profiles", [aProfile()]);
    db.seed("reading_passages", []);
    db.seed("user_xp", [aUserXp()]);
    db.seed("user_vocabulary", []);
    stubPassage(backend);
    backend.stubFunction("translate-phrase", { translation: "الصبح" });
  });

  test("marks English words in one pass and saves them with their meaning", async ({ page, db }) => {
    await page.goto("/reading");
    await readAt(page);

    // Mark mode used to be offered here and do nothing on English text.
    await page.getByRole("button", { name: "علّم ما لا تعرفه" }).click();
    await page.getByRole("button", { name: "morning." }).click();
    await expect(page.getByText("كلمات معلّمة: 1")).toBeVisible();
    await page.getByRole("button", { name: "احفظ 1" }).click();

    await expect.poll(() => db.rows("user_vocabulary").length).toBe(1);
    expect(db.rows("user_vocabulary")[0]).toMatchObject({ word_english: "morning", word_arabic: "الصبح" });
  });

  test("keeps the text size chosen on the next visit", async ({ page }) => {
    await page.goto("/reading");
    await readAt(page);
    await page.getByRole("button", { name: "حجم النص: عادي" }).click();
    const bigger = await page.getByRole("button", { name: /حجم النص/ }).getAttribute("aria-label");
    expect(bigger).not.toBe("حجم النص: عادي");

    await page.reload();
    await expect(page.getByRole("button", { name: bigger! })).toBeVisible();
  });

  test("goes back to the text from a question, keeping the answers given", async ({ page }) => {
    await page.goto("/reading");
    await readAt(page);
    await page.getByRole("button", { name: /ابدأ أسئلة الفهم/ }).click();
    await page.getByRole("button", { name: /to the cafe/i }).click();

    await page.getByRole("button", { name: "إغلاق الجلسة" }).click();
    await expect(page.getByRole("heading", { name: "At the cafe" })).toBeVisible();

    await page.getByRole("button", { name: "أكمل أسئلة الفهم" }).click();
    await expect(page.getByRole("button", { name: /to the cafe/i })).toBeDisabled();
  });
});

test.describe("the comprehension quiz", () => {
  test.beforeEach(async ({ signInAs, db, backend }) => {
    await signInAs("free");
    db.seed("profiles", [aProfile()]);
    db.seed("reading_passages", []);
    db.seed("user_xp", [aUserXp()]);
    stubPassage(backend);
  });

  const startQuiz = async (page: Page) => {
    await page.goto("/reading");
    await readAt(page);
    await expect(page.getByRole("heading", { name: "At the cafe" })).toBeVisible();
    await page.getByRole("button", { name: /ابدأ أسئلة الفهم/ }).click();
  };

  test("asks one question at a time", async ({ page }) => {
    await startQuiz(page);

    await expect(page.getByText("Where did the writer go?")).toBeVisible();
    await expect(page.getByText("What did they order?")).toHaveCount(0);
  });

  test("advances to the next question", async ({ page }) => {
    await startQuiz(page);

    await page.getByRole("button", { name: /to the cafe/i }).click();
    await page.getByRole("button", { name: /السؤال التالي|اعرض النتيجة/ }).click();

    await expect(page.getByText("What did they order?")).toBeVisible();
  });

  test("awards XP for a correct answer", async ({ page, db }) => {
    await startQuiz(page);

    await page.getByRole("button", { name: /to the cafe/i }).click();

    await expect
      .poll(() => Number(db.rows("user_xp")[0]?.total_xp ?? 0), { timeout: 10_000 })
      .toBeGreaterThan(250);
  });

  test("awards nothing for a wrong answer", async ({ page, db }) => {
    await startQuiz(page);

    await page.getByRole("button", { name: /to the market/i }).click();
    await page.waitForTimeout(1000);

    // Paying out regardless would make the quiz a button-mashing exercise.
    expect(Number(db.rows("user_xp")[0]?.total_xp ?? 0)).toBe(250);
  });

  test("marks the daily task done at the end, not at the start", async ({ page }) => {
    await startQuiz(page);
    expect(await completedToday(page)).not.toContain("reading");

    await page.getByRole("button", { name: /to the cafe/i }).click();
    await page.getByRole("button", { name: /السؤال التالي|اعرض النتيجة/ }).click();
    await page.getByRole("button", { name: /^coffee$/i }).click();
    await page.getByRole("button", { name: /السؤال التالي|اعرض النتيجة/ }).click();

    // Opening the quiz is not reading the passage; finishing it is the only
    // signal the page has that the work was actually done.
    await expect.poll(async () => await completedToday(page)).toContain("reading");
  });
});

test.describe("when the passage cannot be generated", () => {
  test.beforeEach(async ({ signInAs, db }) => {
    await signInAs("free");
    db.seed("profiles", [aProfile()]);
    db.seed("reading_passages", []);
    db.seed("user_xp", [aUserXp()]);
  });

  test("retries once before giving up", async ({ page, backend, expectConsoleErrors }) => {
    expectConsoleErrors([/Passage generation failed/]);

    let attempts = 0;
    backend.stubFunction("reading-passage", () => {
      attempts += 1;
      return attempts === 1 ? { status: 503, body: { error: "budget_spent" } } : { passage: PASSAGE };
    });

    await page.goto("/reading");
    await readAt(page);

    // The server returns an honest 503 the moment its generation budget is
    // spent, and the retry path skips the slow drafting model — so a second
    // try usually lands. Surfacing the first failure would send the learner
    // away from a passage they were about to get.
    await expect(page.getByRole("heading", { name: "At the cafe" })).toBeVisible();
    expect(attempts).toBe(2);
  });

  test("says so when both attempts fail", async ({ page, backend, expectConsoleErrors }) => {
    expectConsoleErrors([/.*/]);
    backend.stubFunctionFailure("reading-passage");

    await page.goto("/reading");
    await readAt(page);

    // Two failures is a real outage; leaving the spinner up forever is the one
    // outcome worse than an error.
    await expect(page.getByRole("heading", { name: "في المقهى" })).toHaveCount(0);
    await expect(page.getByText(/فشل|حاول مرة أخرى|تعذّر/).first()).toBeVisible({
      timeout: 20_000,
    });
  });
});
