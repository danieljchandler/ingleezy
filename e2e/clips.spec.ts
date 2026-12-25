import { expect, test, type Page } from "./support/fixtures";
import { serveClipAudio } from "./support/clipAudio";
import { expectPhoneSafe } from "./support/phoneChecks";
import { aDiscoverVideo, aUserVocabulary, videoId } from "../src/test/support/factories";
import type { MemoryDb } from "../src/test/support/postgrest/store";

/**
 * Word Clips: a word, the seconds of a real clip it was said in, a check, a card.
 *
 * Every word comes out of transcripts already in the database, so the things
 * worth pinning are that the meaning shown is one the clip itself gave, that
 * the saved card carries the second it was heard, and that a library too small
 * to teach from says so instead of asking a question with one answer.
 */

const line = (id: string, english: string, arabic: string, startMs: number) => ({
  id,
  english,
  arabic,
  startMs,
  endMs: startMs + 4000,
  tokens: [],
});

const CLIPS = [
  {
    title: "The long drive home",
    transcript_lines: [
      line("a", "The traffic was terrible today.", "الزحمة كانت فظيعة اليوم.", 10_000),
      line("b", "We found a cheap restaurant.", "لقينا مطعم رخيص.", 20_000),
    ],
    vocabulary: [
      { english: "traffic", arabic: "زحمة" },
      { english: "restaurant", arabic: "مطعم" },
    ],
  },
  {
    title: "Kitchen talk",
    transcript_lines: [
      line("c", "There is traffic every morning.", "فيه زحمة كل صباح.", 5_000),
      line("d", "Put the onions in the kitchen.", "حط البصل في المطبخ.", 9_000),
    ],
    vocabulary: [
      { english: "traffic", arabic: "زحمة" },
      { english: "onions", arabic: "بصل" },
      { english: "kitchen", arabic: "مطبخ" },
    ],
  },
];

function seedClips(db: MemoryDb, clips: Array<Record<string, unknown>> = CLIPS, over: Record<string, unknown> = {}) {
  db.seed(
    "discover_videos",
    clips.map((clip, i) =>
      aDiscoverVideo({ id: videoId(i), source: "native", difficulty: "Beginner", ...clip, ...over }),
    ),
  );
  db.seed("user_vocabulary", []);
}

const highlighted = (page: Page) => page.locator("mark");

test.beforeEach(async ({ signInAs, allowExternalHosts }) => {
  allowExternalHosts(["youtube.com", "tiktok.com"]);
  await signInAs("free");
});

test("hears a word in a line, answers what it meant, and keeps it with its moment @phone", async ({ page, db }) => {
  seedClips(db);
  await page.goto("/clips");

  // The word in the most clips comes first, shown in its line and explained.
  await expect(highlighted(page)).toHaveText("traffic");
  await expect(page.getByRole("definition")).toHaveText("زحمة");
  await expect(page.getByRole("button", { name: "شغّل اللحظة" })).toBeVisible();
  await expectPhoneSafe(page);

  // The check hides the Arabic, or it would be a reading test.
  await page.getByRole("button", { name: "اختبر نفسك" }).click();
  await expect(page.getByRole("definition")).toHaveCount(0);
  await expect(page.getByText(/الزحمة كانت|فيه زحمة/)).toHaveCount(0);
  await expectPhoneSafe(page);

  await page.getByRole("button", { name: "زحمة", exact: true }).click();
  await expect(page.getByText("إجابة صحيحة")).toBeVisible();
  const first = (await page.locator("p[lang=en]").textContent())!;
  await page.getByRole("button", { name: "احفظ الكلمة وتابع" }).click();

  await expect(highlighted(page)).not.toHaveText("traffic");
  const saved = db.rows("user_vocabulary");
  expect(saved).toHaveLength(1);
  const fromFirst = first.includes("terrible");
  expect(saved[0]).toMatchObject({
    word_english: "traffic",
    word_arabic: "زحمة",
    sentence_english: first,
    source: "discover",
    moment_video_id: fromFirst ? videoId(0) : videoId(1),
    moment_start_ms: fromFirst ? 10_000 : 5_000,
    moment_end_ms: fromFirst ? 14_000 : 9_000,
  });
});

test("shows the same word in another clip", async ({ page, db }) => {
  seedClips(db);
  await page.goto("/clips");

  const sentence = page.locator("p[lang=en]");
  const first = await sentence.textContent();
  await page.getByRole("button", { name: "لحظة أخرى (1 من 2)" }).click();

  await expect(sentence).not.toHaveText(first!);
  await expect(highlighted(page)).toHaveText("traffic");
});

test("a wrong answer shows the right one, and nothing is kept unless asked", async ({ page, db }) => {
  seedClips(db);
  await page.goto("/clips");

  await page.getByRole("button", { name: "اختبر نفسك" }).click();
  await page.getByRole("button", { name: /^(مطعم|بصل|مطبخ)$/ }).first().click();
  await expect(page.getByText("ليست هذه. المعنى هنا: زحمة")).toBeVisible();

  await page.getByRole("button", { name: "تابع دون حفظ" }).click();
  await expect(highlighted(page)).not.toHaveText("traffic");
  expect(db.rows("user_vocabulary")).toHaveLength(0);
});

test("ends on what was kept, and lets the learner use it in a sentence", async ({ page, db, backend }) => {
  seedClips(db);
  await page.goto("/clips");

  const check = page.getByRole("button", { name: "اختبر نفسك" });
  await expect(check).toBeVisible();
  const total = Number((await page.getByText(/^1\/\d+$/).textContent())!.split("/")[1]);
  for (let i = 0; i < total; i++) {
    await check.click();
    await page.getByRole("button", { name: /^(زحمة|مطعم|بصل|مطبخ)$/ }).first().click();
    await page.getByRole("button", { name: i === 0 ? "احفظ الكلمة وتابع" : "تابع دون حفظ" }).click();
  }

  await expect(page.getByRole("heading", { name: "انتهت الجولة" })).toBeVisible();
  await expect(page.getByText("كلمة واحدة محفوظة")).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "traffic" })).toBeVisible();

  backend.stubFunction("learner-tools", {
    transcript: "The traffic is very bad in my city",
    used: true,
    understandable: true,
    verdict_ar: "جملة واضحة",
    better: null,
    better_ar: null,
    note_ar: "traffic ما تنجمع",
  });
  await page.getByRole("button", { name: "استعمل traffic في جملة" }).click();
  await page.getByRole("textbox", { name: "جملتك بالإنجليزية" }).fill("The traffic is very bad in my city");
  await page.getByRole("button", { name: "صحّح جملتي" }).click();
  await expect(page.getByText("جملة واضحة")).toBeVisible();
  expect(backend.lastCallTo("learner-tools")?.body).toMatchObject({ action: "chunk_coach", phrase: "traffic", meaning: "زحمة" });
});

test("keeps the word on screen when it could not be saved", async ({ page, db, expectConsoleErrors }) => {
  expectConsoleErrors([/.*/]);
  seedClips(db);
  await page.goto("/clips");
  await page.getByRole("button", { name: "اختبر نفسك" }).click();
  await page.getByRole("button", { name: "زحمة", exact: true }).click();
  db.failWrites("user_vocabulary", 500);
  await page.getByRole("button", { name: "احفظ الكلمة وتابع" }).click();

  await expect(page.getByText("تعذّر حفظ الكلمة")).toBeVisible();
  await expect(highlighted(page)).toHaveText("traffic");
});

test("leaves out a word the learner already has", async ({ page, db }) => {
  seedClips(db);
  db.seed("user_vocabulary", [aUserVocabulary({ word_english: "traffic", word_arabic: "زحمة" })]);
  await page.goto("/clips");

  await expect(highlighted(page)).toBeVisible();
  await expect(highlighted(page)).not.toHaveText("traffic");
});

test("plays only the moment, from the stored sound of a clip that is not on YouTube", async ({ page, db }) => {
  await serveClipAudio(page, { ms: 30_000 });
  seedClips(db, CLIPS, { platform: "tiktok", embed_url: "https://www.tiktok.com/embed/v2/7300000000000000000" });
  await page.goto("/clips");
  const from = (await page.locator("p[lang=en]").textContent())!.includes("terrible") ? 10 : 5;

  await page.getByRole("button", { name: "شغّل اللحظة" }).click();
  await expect(page.getByRole("button", { name: "أوقف" })).toBeVisible();
  const at = await page.evaluate(() => document.querySelector("audio")!.currentTime);
  expect(at).toBeGreaterThanOrEqual(from);

  // It stops by itself where the line ends, and the clip does not run on.
  await expect(page.getByRole("button", { name: "اسمعها مرة أخرى" })).toBeVisible({ timeout: 8000 });
  const [end, paused] = await page.evaluate(() => {
    const audio = document.querySelector("audio")!;
    return [audio.currentTime, audio.paused] as const;
  });
  expect(paused).toBe(true);
  expect(end).toBeLessThan(from + 4.8);
});

test("says so when there are too few clips to teach from @phone", async ({ page, db }) => {
  seedClips(db, CLIPS.slice(0, 1));
  await page.goto("/clips");

  await expect(page.getByText("لا كلمات كافية بعد")).toBeVisible();
  await expectPhoneSafe(page);
  await page.getByRole("button", { name: "شاهد المقاطع" }).click();
  await expect(page).toHaveURL(/\/discover$/);
});

test("a failed read offers another try, not an empty shelf", async ({ page, db, expectConsoleErrors }) => {
  expectConsoleErrors([/.*/]);
  seedClips(db);
  db.failAlways("discover_videos", 400);
  await page.goto("/clips");

  await expect(page.getByText("تعذّر تحميل المقاطع")).toBeVisible();
  await expect(page.getByRole("button", { name: "حاول مرة أخرى" })).toBeVisible();
  await expect(page.getByText("لا كلمات كافية بعد")).toHaveCount(0);
});
