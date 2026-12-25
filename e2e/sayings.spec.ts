import { expect, test } from "./support/fixtures";
import { expectPhoneSafe } from "./support/phoneChecks";

/** The two lists for Arabic speakers: everyday phrases, and English words they already use. */

test.describe("without an account", () => {
  test.beforeEach(({ signInAs }) => signInAs("anonymous"));

  test("the front page leads to both", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: /كيف تقول «نعيماً»؟/ }).click();
    await expect(page.getByText("Nice haircut!")).toBeVisible();
    // Honest where English has nothing to say.
    await expect(page.getByText("لا مقابل لها بالإنجليزية").first()).toBeVisible();
    await expect(page.getByRole("button", { name: /^احفظ/ })).toHaveCount(0);

    await page.getByRole("link", { name: /كلمات إنجليزية تعرفها/ }).click();
    await expect(page.getByText("supermarket", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: /ابدأ الدرس الأول/ }).click();
    await expect(page).toHaveURL(/\/learn\//);
  });

  for (const path of ["/everyday-phrases", "/words-you-know"]) {
    test(`${path} fits a phone @phone`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expectPhoneSafe(page);
    });
  }
});

test("a phrase is saved with where it came from", async ({ page, signInAs, db }) => {
  await signInAs("free");
  db.seed("user_vocabulary", []);

  await page.goto("/everyday-phrases");
  await page.getByRole("button", { name: "احفظ: Bless you!" }).click();

  await expect(page.getByRole("button", { name: "محفوظة: Bless you!" })).toBeDisabled();
  expect(db.rows("user_vocabulary")[0]).toMatchObject({
    word_arabic: "يرحمك الله",
    word_english: "Bless you!",
    source: "everyday-phrases",
  });
});
