import { expect, test, type Page } from "./support/fixtures";

/**
 * Fewer doors (Step 8): one Ask page with modes, one Play page and one
 * Progress page with tabs, and not one old address lost.
 *
 * Ten addresses became tabs of three pages. Every one of them is still an
 * address — a bookmark, a notification or a link in an old message must land
 * where it always did — so what is pinned here is that each old address opens
 * its new page with the matching tab on, rather than a 404 or the wrong tab.
 * The tabs are links, so a tap moves the address with it.
 */

/** [address, the page's h1, the tab that must be on]. */
const OLD_ADDRESSES = [
  ["/how-do-i-say", /^اسأل/, "كيف أقول؟"],
  ["/translate", /^اسأل/, "ترجمة"],
  ["/culture-guide", /^اسأل/, "آداب وثقافة"],
  ["/translate/saved", /^اسأل/, "المحفوظة"],
  ["/play", /^العب$/, "ألعاب الكلمات"],
  ["/vocab-games", /^العب$/, "ألعاب الكلمات"],
  ["/battles", /^العب$/, "المعارك"],
  ["/daily-challenge", /^العب$/, "تحدي اليوم"],
  ["/progress", /^تقدّمك$/, "مستواك"],
  ["/profile", /^تقدّمك$/, "مستواك"],
  ["/analytics", /^تقدّمك$/, "الإحصاءات"],
  ["/mistakes", /^تقدّمك$/, "أخطاؤك"],
] as const;

/** The tab row on the page: the one navigation landmark that is not the dock (which links to the clips). */
function tabRow(page: Page) {
  return page.getByRole("navigation").filter({ hasNot: page.getByRole("link", { name: "المقاطع" }) });
}

test.describe("every old address lands on its tab", () => {
  test.beforeEach(async ({ signInAs }) => {
    await signInAs("free");
  });

  for (const [address, title, tab] of OLD_ADDRESSES) {
    test(`${address} opens with «${tab}» on`, async ({ page }) => {
      await page.goto(address);

      await expect(page).toHaveURL(new RegExp(`${address.replace(/\//g, "\\/")}$`));
      await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
      const current = tabRow(page).getByRole("link", { name: tab, exact: true });
      await expect(current).toHaveAttribute("aria-current", "page");
      // Exactly one tab is on.
      await expect(tabRow(page).locator("a[aria-current='page']")).toHaveCount(1);
    });
  }
});

test.describe("the tabs are links", () => {
  test.beforeEach(async ({ signInAs }) => {
    await signInAs("free");
  });

  test("moving between Play's tabs moves the address", async ({ page }) => {
    await page.goto("/play");

    await tabRow(page).getByRole("link", { name: "المعارك", exact: true }).click();
    await expect(page).toHaveURL(/\/battles$/);
    await expect(tabRow(page).getByRole("link", { name: "المعارك", exact: true })).toHaveAttribute("aria-current", "page");

    await page.goBack();
    await expect(page).toHaveURL(/\/play$/);
  });

  test("moving between Progress's tabs moves the address", async ({ page }) => {
    await page.goto("/profile");

    await tabRow(page).getByRole("link", { name: "أخطاؤك", exact: true }).click();
    await expect(page).toHaveURL(/\/mistakes$/);
    await expect(page.getByRole("heading", { name: "أخطاؤك" })).toBeVisible();
  });

  test("Play links the leaderboard beside its title", async ({ page }) => {
    await page.goto("/vocab-games");

    await page.getByRole("link", { name: "لوحة الصدارة" }).click();
    await expect(page).toHaveURL(/\/leaderboard$/);
  });
});

test.describe("the Ask page's box", () => {
  test.beforeEach(async ({ signInAs, db }) => {
    await signInAs("free");
    db.seed("user_vocabulary", []);
    db.seed("user_phrases", []);
  });

  test("sends Arabic to How do I say and asks it there", async ({ page, backend }) => {
    backend.stubFunction("how-do-i-say", {
      success: true,
      result: {
        phrase: "تعبان مرة",
        inputMode: "translation",
        translations: [
          { english: "I'm exhausted", arabic: "تعبان مرة", phonetic_ar: "", context: "", naturalness: 5, isPreferred: true },
        ],
        vocabulary: [],
      },
    });

    await page.goto("/ask");
    await expect(tabRow(page).locator("a[aria-current='page']")).toHaveCount(0);
    await page.getByRole("textbox", { name: "سؤالك" }).fill("تعبان مرة");
    await page.getByRole("button", { name: "اسأل", exact: true }).click();

    await expect(page).toHaveURL(/\/how-do-i-say$/);
    await expect(page.getByText("I'm exhausted")).toBeVisible();
    await expect.poll(() => backend.callsTo("how-do-i-say").length).toBe(1);
    await expect.poll(() => backend.lastCallTo("how-do-i-say")?.body).toMatchObject({ phrase: "تعبان مرة" });

    // A reload does not ask the same question again.
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: /^اسأل/ })).toBeVisible();
    await expect(page.getByText("I'm exhausted")).toHaveCount(0);
    expect(backend.callsTo("how-do-i-say")).toHaveLength(1);
  });

  test("sends English to Translate", async ({ page, backend }) => {
    backend.stubFunction("translate-text", {
      detected_dialect: "Gulf",
      used_dialect: "Gulf",
      sentences: [{ english: "Long time no see!", arabic: "من زمان ما شفتك!", literal: "" }],
    });

    await page.goto("/ask");
    await page.getByRole("textbox", { name: "سؤالك" }).fill("Long time no see!");
    await page.getByRole("button", { name: "اسأل", exact: true }).click();

    await expect(page).toHaveURL(/\/translate$/);
    await expect(page.getByText("من زمان ما شفتك!")).toBeVisible();
    await expect.poll(() => backend.lastCallTo("translate-text")?.body).toMatchObject({ text: "Long time no see!" });
  });
});

test.describe("the doors", () => {
  test("Me opens Ask, Play and Progress", async ({ page, signInAs }) => {
    await signInAs("free");

    for (const [name, path] of [
      ["اسأل", /\/ask$/],
      ["العب", /\/play$/],
      ["تقدّمك", /\/progress$/],
    ] as const) {
      await page.goto("/me");
      await page.getByRole("link", { name, exact: true }).click();
      await expect(page).toHaveURL(path);
    }
  });

  test("Learn reaches Play through words and grammar", async ({ page, signInAs }) => {
    await signInAs("free");
    await page.goto("/library");

    await page.locator('a[href="/skills/words"]').first().click();
    await page.locator('a[href="/play"]').first().click();
    await expect(page).toHaveURL(/\/play$/);
  });
});

test.describe("signed out", () => {
  test.beforeEach(async ({ signInAs }) => {
    await signInAs("anonymous");
  });

  test("Play and Ask stay open; Progress sends the visitor to sign in", async ({ page }) => {
    await page.goto("/play");
    await expect(page.getByRole("heading", { level: 1, name: /^العب$/ })).toBeVisible();

    await page.goto("/ask");
    await expect(page.getByRole("textbox", { name: "سؤالك" })).toBeVisible();

    await page.goto("/progress");
    await expect(page).toHaveURL(/\/auth/);
  });
});
