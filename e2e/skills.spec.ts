import { expect, test } from "./support/fixtures";

/**
 * The skill pages: one skill, and everything in the app that trains it.
 *
 * Speak took over from the old Talk tab. It is a page rather than a straight
 * link to /conversation because that page starts a live voice call the moment
 * it loads: right when you chose to call, wrong when you only picked a skill.
 */

test.describe("the skill pages", () => {
  test.beforeEach(async ({ signInAs }) => {
    await signInAs("free");
  });

  test("speak leads with the tutor call, one deliberate tap away", async ({ page }) => {
    await page.goto("/skills/speak");
    await expect(page.getByRole("heading", { level: 1, name: "تحدّث" })).toBeVisible();
    await expect(page.getByRole("link", { name: /مكالمة مع المعلّم/ })).toHaveAttribute("href", "/conversation");
    // Arriving here must not have started a call already.
    await expect(page).toHaveURL(/\/skills\/speak$/);
  });

  test("the old Talk address lands on Speak", async ({ page }) => {
    await page.goto("/talk");
    await expect(page).toHaveURL(/\/skills\/speak$/);
  });

  test("every reading surface has a door on Read", async ({ page }) => {
    await page.goto("/skills/read");
    for (const path of ["/reading", "/reading-library", "/souq-news", "/stories"]) {
      await expect(page.locator(`a[href="${path}"]`)).toBeVisible();
    }
  });

  test("words and grammar leads with the reviews that are due", async ({ page }) => {
    await page.goto("/skills/words");
    await expect(page.getByRole("link", { name: /مراجعة.*البطاقات التي حان وقتها/ })).toHaveAttribute("href", "/review");
    await expect(page.getByRole("heading", { name: "القواعد" })).toBeVisible();
    // Not open to learners yet, so not on their list.
    await expect(page.locator('a[href="/camera"]')).toHaveCount(0);
  });

  test("a mistyped skill goes back to Learn", async ({ page }) => {
    await page.goto("/skills/juggling");
    await expect(page).toHaveURL(/\/library$/);
  });

  test("Learn stays lit in the dock", async ({ page }) => {
    await page.goto("/skills/listen");
    await expect(
      page.getByRole("navigation", { name: "التنقل الرئيسي" }).getByRole("link", { name: "تعلّم" }),
    ).toHaveAttribute("aria-current", "page");
  });
});
