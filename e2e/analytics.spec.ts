import { expect, test } from "./support/fixtures";
import {
  aUserVocabulary,
  aUserXp,
  aVocabularyWord,
  aWordReview,
  TEST_USER_ID,
} from "../src/test/support/factories";
import type { Page } from "@playwright/test";
import type { MemoryDb } from "../src/test/support/postgrest/store";

/**
 * Learning Analytics.
 *
 * Every figure on this page is derived in the browser from six parallel
 * queries, and the derivation is the only place several of these numbers exist
 * at all — nothing stores an accuracy, a stage breakdown or an error rate. That
 * makes the page a pure function of the rows underneath it, and it means a
 * quiet arithmetic change here is invisible everywhere else.
 *
 * The stage breakdown is the part worth guarding hardest. It used to read a
 * persisted `stage` column that only the Anki importer ever wrote, so for words
 * added in-app it never moved no matter how much they were reviewed. It now
 * derives from live SRS state using the same helper as useSRSStats, so every
 * screen puts a word in the same band.
 */

function seedAnalytics(db: MemoryDb) {
  db.seed("word_reviews", []);
  db.seed("user_vocabulary", []);
  db.seed("vocabulary_words", []);
  db.seed("review_streaks", []);
  db.seed("user_xp", [aUserXp({ total_xp: 0, level: 1 })]);
  db.seed("daily_challenge_completions", []);
  db.seed("review_log", []);
}

/**
 * A saved word with a given review history.
 *
 * `ease_factor` carries FSRS *stability*, not the SM-2 ease it is named after —
 * the stage helper reads it as stability, so the numbers here are days.
 */
const aReviewed = (
  id: string,
  { reviews = 0, correct = 0, reps = 0, stability = 0, createdAt = "2024-01-01T00:00:00Z" } = {},
) =>
  aUserVocabulary({
    id,
    user_id: TEST_USER_ID,
    word_arabic: `كلمة-${id}`,
    word_english: `word ${id}`,
    review_count: reviews,
    correct_count: correct,
    repetitions: reps,
    ease_factor: stability,
    created_at: createdAt,
    last_reviewed_at: reviews > 0 ? new Date().toISOString() : null,
  });

/** The value of one of the page's figures, found by what it is called. */
const figure = (page: Page, name: string) =>
  page
    .locator("dl > div")
    .filter({ has: page.getByText(name, { exact: true }) })
    .locator("dd");

test.describe("getting in", () => {
  test("sends a signed-out visitor to sign in", async ({ page, signInAs }) => {
    await signInAs("anonymous");

    await page.goto("/analytics");

    await expect(page).toHaveURL(/\/auth/);
  });
});

test.describe("the headline figures", () => {
  test.beforeEach(async ({ signInAs, db }) => {
    await signInAs("free");
    seedAnalytics(db);
  });

  test("counts curriculum reviews and saved words together", async ({ page, db }) => {
    db.seed("vocabulary_words", [aVocabularyWord({ id: "vw-1" })]);
    db.seed("word_reviews", [
      aWordReview({ id: "wr-1", word_id: "vw-1", review_count: 4, correct_count: 3 }),
    ]);
    db.seed("user_vocabulary", [aReviewed("a", { reviews: 6, correct: 3 })]);

    await page.goto("/analytics");

    // Two decks, one total. A learner does not think of them separately, and
    // splitting the figure would make both look smaller than their effort.
    await expect(figure(page, "إجمالي الكلمات")).toHaveText("2");
  });

  test("computes accuracy across every review", async ({ page, db }) => {
    db.seed("user_vocabulary", [
      aReviewed("a", { reviews: 10, correct: 7 }),
      aReviewed("b", { reviews: 10, correct: 8 }),
    ]);

    await page.goto("/analytics");

    // 15 of 20. Weighted by reviews rather than averaged per word, so a word
    // reviewed once does not count as much as one reviewed fifty times.
    await expect(figure(page, "الدقة")).toHaveText("75%");
    await expect(figure(page, "المراجعات")).toHaveText("20");
  });

  test("shows a dash rather than 0% or NaN for an unreviewed deck", async ({ page, db }) => {
    db.seed("user_vocabulary", [aReviewed("a")]);

    await page.goto("/analytics");

    // 0/0 is the state of every new account, so the guard is the common path.
    // Nothing answered is not everything answered wrongly.
    await expect(figure(page, "الدقة")).toHaveText("—");
    await expect(page.getByText(/NaN/)).toHaveCount(0);
  });

  test("estimates study time from the review count", async ({ page, db }) => {
    db.seed("user_vocabulary", [aReviewed("a", { reviews: 40, correct: 40 })]);

    await page.goto("/analytics");

    // Half a minute per review, labelled "تقديري" — nothing times a session,
    // so the number is presented as the guess it is.
    await expect(figure(page, "دقيقة دراسة (تقديري)")).toHaveText("≈ 20");
  });

  test("shows XP and level from the gamification row", async ({ page, db }) => {
    db.seed("user_xp", [aUserXp({ total_xp: 12500, level: 7 })]);

    await page.goto("/analytics");

    // Formatted with separators: five figures of XP is normal by the time a
    // learner looks at this page.
    await expect(page.getByText("12,500")).toBeVisible();
    await expect(page.getByText("نقطة، المستوى 7")).toBeVisible();
  });

  test("shows the streak and the best one", async ({ page, db }) => {
    db.seed("review_streaks", [
      { user_id: TEST_USER_ID, current_streak: 5, longest_streak: 30 },
    ]);

    await page.goto("/analytics");

    await expect(figure(page, "أطول سلسلة بالأيام")).toHaveText("30");
  });
});

test.describe("word mastery", () => {
  test.beforeEach(async ({ signInAs, db }) => {
    await signInAs("free");
    seedAnalytics(db);
  });

  test("derives each word's stage from live SRS state", async ({ page, db }) => {
    db.seed("user_vocabulary", [
      // Never reviewed → New.
      aReviewed("new", { reps: 0, stability: 0 }),
      // Reviewed, low stability → early stages.
      aReviewed("learning", { reps: 1, stability: 1 }),
      // Months of stability → mastered.
      aReviewed("mastered", { reps: 12, stability: 400 }),
    ]);

    await page.goto("/analytics");

    // The stage is computed from `repetitions` and stability, not read from a
    // column. The persisted `stage` this replaced was only ever written by the
    // Anki importer, so for words added in-app this chart never moved.
    await expect(page.getByText("إتقان الكلمات")).toBeVisible();
    await expect(figure(page, "أتقنتها")).toHaveText("33%");
    await expect(figure(page, "جديدة")).toHaveText("1");
    await expect(figure(page, "متقنة")).toHaveText("1");
  });

  test("shows every stage band even when empty", async ({ page, db }) => {
    db.seed("user_vocabulary", [aReviewed("a", { reps: 0, stability: 0 })]);

    await page.goto("/analytics");
    await expect(page.getByText("إتقان الكلمات")).toBeVisible();

    // Six fixed bands. Hiding the empty ones would make progress look like it
    // had nowhere left to go.
    for (const band of ["جديدة", "بدأت بها", "مألوفة", "متمرّن عليها", "قوية", "متقنة"]) {
      await expect(figure(page, band)).toHaveText(band === "جديدة" ? "1" : "0");
    }
  });

  test("reports zero mastery rather than dividing by zero", async ({ page }) => {
    await page.goto("/analytics");

    await expect(page.getByText("إتقان الكلمات")).toBeVisible();
    await expect(page.getByText(/NaN|Infinity/)).toHaveCount(0);
  });
});

test.describe("this week", () => {
  test.beforeEach(async ({ signInAs, db }) => {
    await signInAs("free");
    seedAnalytics(db);
  });

  test("counts only words saved in the last seven days", async ({ page, db }) => {
    const daysAgo = (n: number) =>
      new Date(Date.now() - n * 86_400_000).toISOString();

    db.seed("user_vocabulary", [
      aReviewed("recent-1", { createdAt: daysAgo(1) }),
      aReviewed("recent-2", { createdAt: daysAgo(6) }),
      aReviewed("old", { createdAt: daysAgo(40) }),
    ]);

    await page.goto("/analytics");

    await expect(page.getByText("هذا الأسبوع")).toBeVisible();
    await expect(figure(page, "كلمات جديدة")).toHaveText("2");
  });

  test("ignores a word with no created_at at all", async ({ page, db }) => {
    db.seed("user_vocabulary", [aReviewed("a", { createdAt: null as never })]);

    await page.goto("/analytics");

    // A null date through `new Date()` is Invalid, and `Invalid >= weekAgo` is
    // false — but relying on that would be an accident. The explicit guard is
    // what makes it deliberate.
    await expect(page.getByText("هذا الأسبوع")).toBeVisible();
    await expect(figure(page, "كلمات جديدة")).toHaveText("0");
  });

  test("counts completed daily challenges", async ({ page, db }) => {
    const today = new Date();
    const key = (d: Date) => d.toISOString().slice(0, 10);
    const back = (n: number) => new Date(today.getTime() - n * 86_400_000);

    db.seed("daily_challenge_completions", [
      { id: "c0", user_id: TEST_USER_ID, challenge_date: key(back(0)), score: 5, max_score: 5 },
      { id: "c1", user_id: TEST_USER_ID, challenge_date: key(back(1)), score: 4, max_score: 5 },
      { id: "c2", user_id: TEST_USER_ID, challenge_date: key(back(2)), score: 3, max_score: 5 },
    ]);

    await page.goto("/analytics");

    await expect(figure(page, "تحديات أكملتها منذ البداية")).toHaveText("3");
  });
});

test.describe("the review history", () => {
  test("draws a bar a day and an accuracy a week from the review log", async ({ page, signInAs, db }) => {
    await signInAs("free");
    seedAnalytics(db);
    const today = new Date().toISOString();
    db.seed("review_log", [
      { id: "l1", user_id: TEST_USER_ID, deck: "saved_word", card_id: "a", rating: "good", reviewed_at: today },
      { id: "l2", user_id: TEST_USER_ID, deck: "saved_word", card_id: "a", rating: "again", reviewed_at: today },
    ]);

    await page.goto("/analytics");

    // The bar's name carries the whole reading, so it needs neither a hover nor an axis.
    const days = page.getByRole("list", { name: "المراجعات في كل يوم" }).getByRole("listitem");
    await expect(days).toHaveCount(14);
    await expect(days.last()).toHaveAccessibleName(/مراجعتان$/);
    await expect(days.first()).toHaveAccessibleName(/لا مراجعات$/);

    const weeks = page.getByRole("list", { name: "الدقة في كل أسبوع" }).getByRole("listitem");
    await expect(weeks).toHaveCount(4);
    await expect(weeks.last()).toHaveAccessibleName(/50%، مراجعتان$/);
  });
});

test.describe("the review forecast", () => {
  test.beforeEach(async ({ signInAs, db }) => {
    await signInAs("free");
    seedAnalytics(db);
  });

  test("shows how much is due today", async ({ page, db }) => {
    db.seed("user_vocabulary", [
      aReviewed("due", { reps: 2, stability: 3 }),
    ]);

    await page.goto("/analytics");

    await expect(page.getByRole("list", { name: "البطاقات المستحقة في كل يوم" }).getByRole("listitem")).toHaveCount(7);
    // Named as combined, because the two decks have separate review pages and
    // a learner otherwise has to add the two numbers themselves.
    await expect(page.getByText(/مجموع المنهج مع كلماتك المحفوظة/)).toBeVisible();
    await expect(page.getByText("مستحقة اليوم")).toBeVisible();
  });

  test("shows zero due rather than a blank on a clear day", async ({ page }) => {
    await page.goto("/analytics");

    await expect(figure(page, "مستحقة اليوم")).toHaveText("0");
  });
});

test.describe("when the data will not load", () => {
  test("says so and offers another try", async ({
    page,
    signInAs,
    db,
    expectConsoleErrors,
  }) => {
    expectConsoleErrors([/.*/]);
    await signInAs("free");
    seedAnalytics(db);
    db.failAlways("user_vocabulary", 500);
    db.failAlways("word_reviews", 500);

    await page.goto("/analytics");

    // The two word sources drive nearly every figure, so losing them is an
    // error to retry: not a spinner that never ends, and not a page of zeros.
    await expect(page.getByText("تعذّر تحميل إحصاءاتك")).toBeVisible();
    await expect(page.getByRole("button", { name: "حاول مرة أخرى" })).toBeVisible();
    await expect(page.getByText("إجمالي الكلمات")).toHaveCount(0);
  });

  test("still renders when only the optional queries fail", async ({
    page,
    signInAs,
    db,
    expectConsoleErrors,
  }) => {
    expectConsoleErrors([/.*/]);
    await signInAs("free");
    seedAnalytics(db);
    db.seed("user_vocabulary", [aReviewed("a", { reviews: 2, correct: 2 })]);
    db.failAlways("review_streaks", 500);
    db.failAlways("user_xp", 500);
    db.failAlways("review_log", 500);

    await page.goto("/analytics");

    // Only the two word sources are rethrown; losing the rest costs its own
    // figures and not the page.
    await expect(page.getByText("إجمالي الكلمات")).toBeVisible();
    await expect(figure(page, "أطول سلسلة بالأيام")).toHaveText("0");
    await expect(page.getByText("تعذّر تحميل سجل المراجعات")).toBeVisible();
  });
});
