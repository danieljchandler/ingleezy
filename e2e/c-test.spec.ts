import type { Page } from "@playwright/test";
import { expect, test } from "./support/fixtures";
import { buildPassage, PASSAGES } from "../src/lib/cTest";

/** The longer reading check: passages with cut words, an estimate, and a level that nobody changes. */

const passages = PASSAGES.map((p) => buildPassage(p));

async function fill(page: Page, index: number, count = passages[index].gaps.length) {
  const gaps = page.getByRole("textbox");
  await expect(gaps).toHaveCount(passages[index].gaps.length);
  for (let i = 0; i < count; i++) await gaps.nth(i).fill(passages[index].gaps[i].answer);
}

test("reads up to B1, saves the estimate, and changes nothing else @phone", async ({ page, signInAs, db }) => {
  await signInAs("free");
  db.seed("c_test_results", []);
  const before = JSON.stringify(db.rows("profiles"));
  await page.goto("/placement/c-test");
  await expect(page.getByText(/لا نتائج بعد/)).toBeVisible();
  await page.getByRole("button", { name: /ابدأ الاختبار/ }).click();

  for (let i = 0; i < 3; i++) {
    await fill(page, i);
    await page.getByRole("button", { name: "تحقّق" }).click();
    await expect(page.getByText("12 من 12 صحيحة")).toBeVisible();
    await page.getByRole("button", { name: "النص التالي" }).click();
  }
  // Two right out of twelve: the test stops here instead of showing the hardest one.
  await fill(page, 3, 2);
  await page.getByRole("button", { name: "تحقّق" }).click();
  await expect(page.getByText("2 من 12 صحيحة")).toBeVisible();
  await page.getByRole("button", { name: "النتيجة" }).click();

  await expect(page.getByText("B1", { exact: true }).first()).toBeVisible();
  await expect.poll(() => db.rows("c_test_results").length).toBe(1);
  expect(db.rows("c_test_results")[0]).toMatchObject({ detail: { level: "B1" } });
  expect(JSON.stringify(db.rows("profiles"))).toBe(before);
});

test("Enter moves to the next gap", async ({ page, signInAs, db }) => {
  await signInAs("free");
  db.seed("c_test_results", []);
  await page.goto("/placement/c-test");
  await page.getByRole("button", { name: /ابدأ الاختبار/ }).click();
  const gaps = page.getByRole("textbox");
  await gaps.first().fill("ry");
  await gaps.first().press("Enter");
  await expect(gaps.nth(1)).toBeFocused();
});

test("a result that did not save says so and can be saved again", async ({ page, signInAs, db, expectConsoleErrors }) => {
  expectConsoleErrors([/status of 50/]);
  await signInAs("free");
  db.seed("c_test_results", []);
  await page.goto("/placement/c-test");
  await page.getByRole("button", { name: /ابدأ الاختبار/ }).click();
  await fill(page, 0, 1);
  await page.getByRole("button", { name: "تحقّق" }).click();
  db.failNextWrite("c_test_results");
  await page.getByRole("button", { name: "النتيجة" }).click();
  await expect(page.getByText("لم تُحفظ نتيجتك.")).toBeVisible();
  await page.getByRole("button", { name: "احفظها مرة أخرى" }).click();
  await expect.poll(() => db.rows("c_test_results").length).toBe(1);
});

test("the placement quiz links to it", async ({ page, signInAs, db }) => {
  await signInAs("free");
  db.seed("c_test_results", []);
  await page.goto("/placement");
  await page.getByRole("link", { name: /اختبار أطول/ }).click();
  await expect(page).toHaveURL(/\/placement\/c-test/);
});
