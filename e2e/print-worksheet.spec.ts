import { expect, test } from "./support/fixtures";
import { expectPhoneSafe } from "./support/phoneChecks";
import { aUserVocabulary } from "../src/test/support/factories";
import type { MemoryDb } from "../src/test/support/postgrest/store";

/** A worksheet from the learner's saved words: made on the page, laid out for A4. */

const SAVED: Array<[string, string, string?]> = [
  ["cheap", "رخيص", "We found a cheap restaurant."],
  ["traffic", "زحمة", "The traffic was terrible today."],
  ["kitchen", "مطبخ", "She is in the kitchen now."],
  ["borrow", "يستعير", "Can I borrow your pen?"],
  ["ticket", "تذكرة", "I lost my ticket at the station."],
  ["figure out", "يفهم", "I need to figure out the plan."],
  ["window", "شباك", "Please open the window a little."],
  ["bridge", "جسر", "We walked over the old bridge."],
  ["early", "بدري", "I wake up early on Sundays."],
  ["heavy", "ثقيل", "This bag is too heavy for me."],
  ["neighbor", "جار", "My neighbor has two cats."],
  ["spoon", "ملعقة", "I need a spoon for the soup."],
];

const seedWords = (db: MemoryDb, count = SAVED.length) =>
  db.seed(
    "user_vocabulary",
    SAVED.slice(0, count).map(([word_english, word_arabic, sentence_english]) =>
      aUserVocabulary({ word_english, word_arabic, sentence_english, dialect: "Gulf" }),
    ),
  );

test.beforeEach(async ({ signInAs }) => {
  await signInAs("free");
});

test("makes a sheet from saved words and calls nothing @phone", async ({ page, db, backend }) => {
  seedWords(db);
  await page.goto("/print/worksheet");
  const sheet = page.getByRole("article", { name: "ورقة التدريب" });
  for (const title of ["صِل الكلمة بمعناها", "أكمل الجملة", "ابحث عن الكلمة", "تتبّع الكلمة ثم اكتبها", "اكتبها بالإنجليزية"]) {
    await expect(sheet.getByRole("heading", { name: title }).first()).toBeVisible();
  }
  await expect(sheet.getByRole("region", { name: "الإجابات" })).toBeVisible();
  await expectPhoneSafe(page);
  expect(backend.callsTo("learner-tools")).toHaveLength(0);

  const before = await sheet.textContent();
  await page.getByRole("button", { name: "ورقة أخرى" }).click();
  await expect.poll(() => sheet.textContent()).not.toBe(before);
});

test("prints on A4 with the answers on their own page and the app left out", async ({ page, db }) => {
  seedWords(db);
  await page.goto("/print/worksheet");
  await expect(page.getByRole("article", { name: "ورقة التدريب" })).toBeVisible();
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("button", { name: "ورقة أخرى" })).toBeHidden();
  await expect(page.getByRole("heading", { level: 1 })).toBeHidden();
  const paper = await page.evaluate(() => ({
    body: getComputedStyle(document.body).backgroundColor,
    key: getComputedStyle(document.querySelector(".ws-key")!).breakBefore,
    word: getComputedStyle(document.querySelector(".ws-match .ws-en:not(.ws-num)")!).direction,
  }));
  expect(paper).toEqual({ body: "rgb(255, 255, 255)", key: "page", word: "ltr" });
  // Three sheets of paper at most: two of work, one of answers.
  const pdf = await page.pdf({ preferCSSPageSize: true });
  expect(pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g)?.length).toBe(3);
});

test("the button opens the print dialog", async ({ page, db }) => {
  seedWords(db);
  await page.addInitScript(() => {
    window.print = () => document.documentElement.setAttribute("data-printed", "yes");
  });
  await page.goto("/print/worksheet");
  await page.getByRole("button", { name: "اطبعها أو احفظها ملفاً" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-printed", "yes");
});

test("says how to get a sheet when there are too few words", async ({ page, db }) => {
  seedWords(db, 3);
  await page.goto("/print/worksheet");
  await expect(page.getByText("لا كلمات كافية بعد")).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(0);
});

test("a list that failed to load is not an empty one", async ({ page, db, expectConsoleErrors }) => {
  expectConsoleErrors([/.*/]);
  db.failAlways("user_vocabulary", 500);
  await page.goto("/print/worksheet");
  await expect(page.getByText("تعذّر تحميل كلماتك")).toBeVisible({ timeout: 20_000 });
});
