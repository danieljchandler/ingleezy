import { expect, test } from "./support/fixtures";

/**
 * The shell every page wears: the dock, and the home button where there is none.
 *
 * Getting either backwards is quiet: a duplicate home button looks fine and
 * wastes the corner, and a missing one on a page with no dock strands someone
 * mid-lesson. Neither shows up as a broken test elsewhere.
 */

test.describe("the shell", () => {
  test.beforeEach(async ({ signInAs }) => {
    await signInAs("free");
  });

  test("carries the way to your account wherever the dock is showing", async ({ page }) => {
    await page.goto("/reading");

    await page.getByRole("navigation", { name: "التنقل الرئيسي" }).getByRole("link", { name: "أنا" }).click();
    await expect(page).toHaveURL(/\/me$/);
  });

  test("opens the assistant from the middle of the dock, over the page you are on", async ({ page }) => {
    await page.goto("/reading");

    await page.getByTestId("dock-ask").click();
    await expect(page.getByRole("dialog").or(page.getByRole("complementary")).first()).toBeVisible();
    await expect(page).toHaveURL(/\/reading$/);
  });

  test("stays a way out on the pages that have no dock", async ({ page }) => {
    await page.goto("/reset-password");

    // This route hides the dock, as every focused flow does. Swapping its only
    // escape hatch for a profile link would strand whoever landed on it.
    await expect(page.getByRole("navigation", { name: "التنقل الرئيسي" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: /حسابك/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "الرئيسية" })).toBeVisible();
  });

  test("stands up beside the page at desktop width, and never over it", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto("/reading");

    const dock = (await page.getByRole("navigation", { name: "التنقل الرئيسي" }).boundingBox())!;
    const heading = (await page.getByRole("heading", { level: 1 }).boundingBox())!;

    // Arabic reads from the right, so the rail is on the right.
    expect(dock.x + dock.width).toBeCloseTo(1280, 0);
    expect(dock.height).toBeGreaterThan(700);
    expect(heading.x + heading.width).toBeLessThanOrEqual(dock.x);
  });

  test("leaves the end of a page clear of the bar on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/library");
    // Today's plan arrives after the title and pushes the page down.
    await expect(page.getByRole("region", { name: "خطة اليوم" })).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));

    const dock = (await page.getByRole("navigation", { name: "التنقل الرئيسي" }).boundingBox())!;
    const last = (await page.getByText("مسار التعلّم").boundingBox())!;
    expect(last.y + last.height).toBeLessThan(dock.y);
  });

  test("does not offer the same destination twice", async ({ page }) => {
    await page.goto("/reading");

    // The dock owns "home" now — its المقاطع tab is the front door. A second home
    // control in the corner is the duplication this swap exists to remove.
    await expect(page.getByRole("button", { name: "الرئيسية" })).toHaveCount(0);
    await expect(
      page.getByRole("navigation", { name: "التنقل الرئيسي" }).getByRole("link", { name: "المقاطع" }),
    ).toHaveAttribute("href", "/");
  });
});
