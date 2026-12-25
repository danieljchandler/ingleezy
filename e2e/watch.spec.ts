import { expect, test } from "./support/fixtures";
import { expectPhoneSafe } from "./support/phoneChecks";
import { aDiscoverVideo, aProfile, videoId } from "../src/test/support/factories";
import type { MemoryDb } from "../src/test/support/postgrest/store";

/**
 * The Watch screen: one video, its transcript, and four tools for a line.
 *
 * Two kinds of video share it, and they store their lines opposite ways round.
 * On this app's own English uploads `english` is the line as spoken and
 * `arabic` its dialect scaffold; on videos bridged from Hakiya the speech is
 * Arabic and `translation` is its English. The page used to render `arabic` as
 * the spoken line on both — so on an English video, the English being studied
 * never appeared at all. That is the main thing pinned here.
 */

const ENGLISH_LINES = [
  {
    id: "l0",
    english: "So how was the drive back?",
    arabic: "طيب، شلون كانت الرجعة؟",
    literal: "إذن كيف كانت الرجعة؟",
    startMs: 1000,
    endMs: 4000,
    tokens: [],
  },
  {
    id: "l1",
    english: "Honestly, that was rough.",
    arabic: "بصراحة، كانت صعبة.",
    startMs: 4000,
    endMs: 7000,
    tokens: [],
  },
];

const ARABIC_LINES = [
  { id: "a0", arabic: "شلونك اليوم؟", translation: "How are you today?", startMs: 0, endMs: 3000, tokens: [] },
];

function seedVideo(db: MemoryDb, lines: unknown[], over: Record<string, unknown> = {}) {
  db.seed("discover_videos", [
    aDiscoverVideo({
      id: videoId(0),
      title: "The long drive home",
      title_arabic: "مشوار طويل للبيت",
      transcript_lines: lines,
      ...over,
    }),
  ]);
  db.seed("video_likes", []);
  db.seed("video_ratings", []);
  db.seed("user_vocabulary", []);
}

test.beforeEach(async ({ signInAs, allowExternalHosts }) => {
  // The YouTube player loads its iframe API from youtube.com. The fixture
  // blocks it, and the page carries on without a picture — which is all a
  // transcript test needs.
  allowExternalHosts(["youtube.com"]);
  await signInAs("free");
});

const transcript = (page: import("@playwright/test").Page) =>
  page.getByRole("region", { name: "النص" }).getByRole("listitem");

test.describe("an English video", () => {
  test.beforeEach(async ({ db, page }) => {
    seedVideo(db, ENGLISH_LINES);
    await page.goto(`/discover/${videoId(0)}`);
  });

  test("shows the English as spoken, with the dialect scaffold under it @phone", async ({ page }) => {
    const first = transcript(page).first();
    await expect(first).toContainText("So how was the drive back?");
    await expect(first).toContainText("طيب، شلون كانت الرجعة؟");
    await expectPhoneSafe(page);
  });

  test("hides the scaffold when the translation is switched off", async ({ page }) => {
    await page.getByRole("switch", { name: "الترجمة بالخليجي" }).click();

    await expect(transcript(page).first()).toContainText("So how was the drive back?");
    await expect(page.getByText("طيب، شلون كانت الرجعة؟")).toHaveCount(0);
  });

  test("makes each English word a thing to tap @phone", async ({ page }) => {
    await transcript(page).nth(1).getByRole("button", { name: "rough." }).click();

    await expect(page.getByRole("button", { name: "احفظ في كلماتي" })).toBeVisible();
    await expectPhoneSafe(page);
  });

  test("saves a tapped word with the English as the word and the line as context", async ({
    page,
    db,
  }) => {
    await transcript(page).nth(1).getByRole("button", { name: "rough." }).click();
    await page.getByRole("button", { name: "احفظ في كلماتي" }).click();

    await expect.poll(() => db.rows("user_vocabulary").length).toBe(1);
    expect(db.rows("user_vocabulary")[0]).toMatchObject({
      word_english: "rough",
      sentence_english: "Honestly, that was rough.",
      sentence_text: "بصراحة، كانت صعبة.",
      source: "discover",
      // The seconds it was heard in, so its card can go back to them.
      moment_video_id: videoId(0),
      moment_start_ms: 4000,
      moment_end_ms: 7000,
      moment_title: "The long drive home",
    });
  });

  test("opens at the line ?t= names, and saves it once with its moment @phone", async ({ page, db }) => {
    db.seed("user_phrases", []);
    await page.goto(`/discover/${videoId(0)}?t=4.5`);

    const line = transcript(page).nth(1);
    const save = page.getByRole("button", { name: "احفظ السطر" });
    await expect(line.getByRole("button", { name: "احفظ السطر" })).toBeVisible();
    await expectPhoneSafe(page);
    await save.click();

    await expect(line.getByRole("button", { name: "السطر محفوظ" })).toBeDisabled();
    expect(db.rows("user_phrases")).toHaveLength(1);
    expect(db.rows("user_phrases")[0]).toMatchObject({
      phrase_english: "Honestly, that was rough.",
      phrase_arabic: "بصراحة، كانت صعبة.",
      source: "discover",
      moment_video_id: videoId(0),
      moment_start_ms: 4000,
      moment_end_ms: 7000,
    });
  });

  test("names each line's start, so a line can be played from the keyboard", async ({ page }) => {
    await expect(page.getByRole("button", { name: "شغّل من 0:04" })).toBeVisible();
  });
});

test.describe("an Arabic video", () => {
  test("shows the Arabic speech first, with its English under it @phone", async ({ db, page }) => {
    seedVideo(db, ARABIC_LINES, { source: "hakiya", title: "Small talk at work" });
    await page.goto(`/discover/${videoId(0)}`);

    const first = transcript(page).first();
    await expect(first).toContainText("شلونك اليوم؟");
    await expect(first).toContainText("How are you today?");
    await expect(page.getByRole("switch", { name: "الترجمة بالإنجليزية" })).toBeVisible();
    await expectPhoneSafe(page);
  });
});

test.describe("the video stays put while the lines move", () => {
  const LONG = Array.from({ length: 40 }, (_, i) => ({
    ...ENGLISH_LINES[1],
    id: `l${i}`,
    startMs: i * 3000,
    endMs: i * 3000 + 3000,
  }));

  test.beforeEach(async ({ db, page }) => {
    seedVideo(db, LONG);
    await page.goto(`/discover/${videoId(0)}`);
    await transcript(page).last().scrollIntoViewIfNeeded();
  });

  test("on a phone it sticks to the top @phone", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 740 });
    await transcript(page).last().scrollIntoViewIfNeeded();
    await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
    await expect(page.getByRole("navigation", { name: "أدوات المقطع" })).toBeInViewport();
  });

  test("on a wide screen it sits beside them, with its controls under it", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await transcript(page).last().scrollIntoViewIfNeeded();
    const bar = page.getByRole("navigation", { name: "أدوات المقطع" });
    await expect(bar).toBeInViewport();
    await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
    const [tools, line] = [(await bar.boundingBox())!, (await transcript(page).last().boundingBox())!];
    // The chrome reads right to left, so the video is on the right.
    expect(tools.x).toBeGreaterThanOrEqual(line.x + line.width);
  });
});

test("a failed load offers another try rather than a missing video", async ({ db, page, expectConsoleErrors }) => {
  expectConsoleErrors([/.*/]);
  seedVideo(db, ENGLISH_LINES);
  db.failAlways("discover_videos", 400);
  await page.goto(`/discover/${videoId(0)}`);
  await expect(page.getByText("تعذّر تحميل الفيديو")).toBeVisible();

  db.clearFailure("discover_videos");
  await page.getByRole("button", { name: "حاول مرة أخرى" }).click();
  await expect(transcript(page).first()).toContainText("So how was the drive back?");
});

test.describe("the toolbar", () => {
  test.beforeEach(async ({ db, page }) => {
    seedVideo(db, ENGLISH_LINES);
    await page.goto(`/discover/${videoId(0)}`);
  });

  test("steps through the speeds and back to normal", async ({ page }) => {
    const bar = page.getByRole("navigation", { name: "أدوات المقطع" });
    for (const speed of ["0.75", "0.5", "1.25", "1"]) {
      await bar.getByRole("button", { name: /السرعة/ }).click();
      await expect(bar.getByRole("button", { name: `السرعة ${speed}×` })).toBeVisible();
    }
  });

  test("says when it will stop after each line", async ({ page }) => {
    const pause = page.getByRole("button", { name: "وقفة بعد السطر" });
    await expect(pause).toHaveAttribute("aria-pressed", "false");
    await pause.click();
    await expect(pause).toHaveAttribute("aria-pressed", "true");
  });
});

test.describe("leaving", () => {
  test("goes to the library from a link opened cold", async ({ db, page }) => {
    seedVideo(db, ENGLISH_LINES);
    await page.goto(`/discover/${videoId(0)}`);

    await page.getByRole("button", { name: "رجوع" }).click();

    await expect(page).toHaveURL(/\/library$/);
  });

  test("goes back to where the learner came from", async ({ db, backend, page }) => {
    seedVideo(db, ENGLISH_LINES);
    db.seed("profiles", [aProfile({ placement_level: null, placement_level_gulf: null })]);
    backend.stubFunction("discover-feed", { items: [], cold_start: false, seed: 1 });
    await page.goto("/discover");
    await page.getByRole("tab", { name: "تصفح" }).click();
    await page.getByRole("button", { name: /The long drive home/ }).click();
    await expect(transcript(page).first()).toContainText("So how was the drive back?");

    await page.getByRole("button", { name: "رجوع" }).click();

    await expect(page).toHaveURL(/\/discover$/);
  });
});
