import { idFor, loadCurriculum, wordKey } from "../scripts/curriculum/build-seed.mjs";
import { lessonSteps } from "../src/lib/courseLesson";
import type { LessonContent } from "../src/lib/lessonContent";
import { aLesson, aLessonProgress, aProfile, aStage, aVocabularyWord } from "../src/test/support/factories";
import type { MemoryDb } from "../src/test/support/postgrest/store";
import { expect, test, type Page } from "./support/fixtures";
import { expectPhoneSafe } from "./support/phoneChecks";

/**
 * The English course, with its real lessons: from the library's door to the end
 * of the first one. The backend holds what the seed migration writes.
 */

const { stages, units } = loadCurriculum();
const stageId = (stage: number) => idFor(`stage-${stage}`);

function seedCourse(db: MemoryDb) {
  db.seed("curriculum_stages", stages.map((s) => aStage({ id: stageId(s.stage), stage_number: s.stage, display_order: s.stage, name: s.name, name_arabic: s.nameAr, cefr_level: s.cefr })));
  db.seed("lessons", units.map((unit, i) => {
    const { key, stage, number, title, titleAr, minutes, gaps: _gaps, words: _words, ...content } = unit;
    return aLesson({
      id: idFor(key), source_key: key, stage_id: stageId(stage), lesson_number: number, display_order: i + 1, title, title_arabic: titleAr,
      duration_minutes: minutes, dialect_module: "All", review_status: "unreviewed", content,
    });
  }));
  db.seed("vocabulary_words", units.flatMap((unit) => unit.words.map((w, i) => aVocabularyWord({
    id: idFor(wordKey(unit.key, w.en)), lesson_id: idFor(unit.key), display_order: i, dialect_module: "All",
    word_english: w.en, word_arabic: w.ar, glosses: { ...(w.gulf && { Gulf: w.gulf }) },
    example_english: w.ex, example_arabic: w.exAr, teaching_note: w.note ?? null,
  }))));
  db.seed("word_reviews", []);
  db.seed("lesson_progress", []);
}

const unit = units[0];
const content = unit as unknown as LessonContent;
const steps = lessonSteps(content, unit.words.length);

/** Does whatever the screen asks, correctly. */
async function pass(page: Page, index: number) {
  const step = steps[index];
  await expect(page.getByText(`${index + 1} / ${steps.length}`)).toBeVisible();
  const pick = (text: string) => page.getByRole("button", { name: text, exact: true }).click();
  if (step.kind === "question") {
    const q = content.dialogue.questions[step.index];
    await pick(q.options[q.answer]);
  } else if (step.kind === "wordQuiz") {
    const w = unit.words[step.index];
    await pick(step.index % 2 === 1 ? (w.gulf ?? w.ar) : w.en);
  } else if (step.kind === "practice") {
    const p = content.grammar.practice[step.index];
    if (p.type === "choice") await pick(p.options[p.answer]);
    else {
      for (const tile of p.answer.split(/\s+/)) {
        await page.getByRole("group", { name: "الكلمات المتاحة" }).getByRole("button", { name: tile, exact: true }).first().click();
      }
      await page.getByRole("button", { name: "تحقّق" }).click();
    }
  }
  await page.getByRole("button", { name: index === 0 ? "ابدأ" : index === steps.length - 1 ? "أنهِ الدرس" : "تابع", exact: true }).click();
}

test.beforeEach(async ({ signInAs, db }) => {
  await signInAs("free");
  seedCourse(db);
});

test("a visitor does the whole first lesson from the landing page, and signing up keeps it @phone", async ({ page, db, signInAs }) => {
  test.slow();
  db.seed("review_streaks", []);
  await signInAs("anonymous");
  await page.goto("/");
  await expectPhoneSafe(page);
  await page.getByRole("link", { name: "جرّب الدرس الأول كاملاً دون حساب" }).click();
  await expect(page).toHaveURL(new RegExp(`/learn/${idFor("en-a1-01")}$`));
  for (let i = 0; i < steps.length; i++) await pass(page, i);

  await expect(page.getByRole("heading", { name: "احفظ هذا الدرس" })).toBeVisible();
  await expectPhoneSafe(page);
  expect(db.rows("lesson_progress")).toHaveLength(0);
  await page.getByRole("button", { name: "أنشئ حساباً لتكمل" }).click();
  await expect(page).toHaveURL(/\/auth\?mode=signup$/);

  await signInAs("free");
  await page.goto("/curriculum");
  await expect.poll(() => db.rows("lesson_progress")).toMatchObject([{ lesson_id: idFor("en-a1-01"), status: "completed", best_score: 100 }]);
  await expect.poll(() => db.rows("word_reviews").length).toBe(unit.words.length);
  await expect.poll(() => db.rows("review_streaks")[0]?.current_streak).toBe(1);
});

test("onboarding ends in the first lesson of the learner's level @phone", async ({ page, db }) => {
  db.seed("profiles", [aProfile({ onboarding_completed: false })]);
  await page.goto("/onboarding");
  await page.getByRole("button", { name: "لنبدأ" }).click();
  await page.getByRole("button", { name: "متابعة", exact: true }).click();
  await page.getByRole("button", { name: /ابتدائي/ }).click();
  await page.getByRole("button", { name: "متابعة", exact: true }).click();
  await page.getByRole("button", { name: /العائلة والشريك/ }).click();
  await page.getByRole("button", { name: "متابعة", exact: true }).click();
  await page.getByRole("button", { name: "أرني خطتي" }).click();

  await expect(page.getByRole("heading", { name: "خطتك جاهزة" })).toBeVisible();
  const first = units.find((u) => u.key === "en-a2-01")!;
  await expect(page.getByRole("listitem").first()).toContainText(first.titleAr);
  await expectPhoneSafe(page);
  await page.getByRole("button", { name: "ابدأ الدرس الأول" }).click();
  await expect(page).toHaveURL(new RegExp(`/learn/${idFor(first.key)}$`));
  await expect(page.getByText(first.scene)).toBeVisible();

  // The walkthrough of the dock waits until there is a dock to point at.
  await page.reload();
  await expect(page.getByText(first.scene)).toBeVisible();
  await page.waitForTimeout(600);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("onboarding goes on from a lesson already finished", async ({ page, db }) => {
  db.seed("profiles", [aProfile({ onboarding_completed: false })]);
  db.seed("lesson_progress", [aLessonProgress({ lesson_id: idFor("en-a1-01"), status: "completed", completed_at: new Date().toISOString() })]);
  await page.goto("/onboarding");
  await page.getByRole("button", { name: "لنبدأ" }).click();
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "متابعة", exact: true }).click();
  await page.getByRole("button", { name: "أرني خطتي" }).click();
  await page.getByRole("button", { name: "ابدأ الدرس التالي" }).click();
  await expect(page).toHaveURL(new RegExp(`/learn/${idFor("en-a1-02")}$`));
});

test("a learner goes from the library through the whole first lesson", async ({ page, db }) => {
  test.slow();
  await page.goto("/library");
  await page.getByRole("link", { name: /مسار التعلّم/ }).click();
  await expect(page.locator("ol > li > a")).toHaveCount(30);
  // This learner placed at A2, so the way in is the second stage; the first is open all the same.
  await expect(page.getByRole("link", { name: /ابدأ من هنا/ })).toHaveAttribute("href", `/learn/${idFor("en-a2-01")}`);
  await page.getByRole("listitem").getByRole("link", { name: new RegExp(unit.title) }).click();

  for (let i = 0; i < steps.length; i++) await pass(page, i);

  await expect(page.getByText("100%")).toBeVisible();
  await expect.poll(() => db.rows("word_reviews").length).toBe(unit.words.length);
  await expect.poll(() => db.rows("lesson_progress")[0]?.status).toBe("completed");

  // On to the second lesson, which starts at its own beginning.
  await page.getByRole("button", { name: "الدرس التالي" }).click();
  await expect(page).toHaveURL(new RegExp(`/learn/${idFor(units[1].key)}$`));
  await expect(page.getByText(units[1].titleAr).first()).toBeVisible();
});

test("a lesson left halfway opens on the same screen", async ({ page }) => {
  await page.goto(`/learn/${idFor(unit.key)}`);
  for (let i = 0; i < 4; i++) await pass(page, i);
  await expect(page.getByText(`5 / ${steps.length}`)).toBeVisible();
  await page.reload();
  await expect(page.getByText(`5 / ${steps.length}`)).toBeVisible();
});
