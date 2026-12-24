import { expect, test, type Page } from "./support/fixtures";
import {
  aProfile,
  aUserPhrase,
  aUserVocabulary,
  phraseId,
  vocabId,
} from "../src/test/support/factories";
import { TEST_USER_ID } from "../src/test/support/server/session";

/**
 * Settings and the pricing page — everything that changes the account itself.
 *
 * Settings is the only screen where a learner can undo an onboarding choice, and
 * the fields it writes are read by nearly every other page: `preferred_dialect`
 * drives the theme and the query keys, `interests` and `learning_reason` are fed
 * verbatim into content generation, `show_on_leaderboard` decides whether their
 * name is public. A save that quietly drops one of those is invisible until the
 * consequence turns up somewhere else entirely, so each is asserted against the
 * persisted row.
 *
 * Checkout and the billing portal hand off by opening a Stripe URL in a new tab.
 * `installBrowserFakes` records those rather than letting the popup navigate —
 * see src/test/support/browser/fakes.ts.
 */

/** URLs the page handed to window.open. */
const openedUrls = (page: Page) =>
  page.evaluate(() => (window as unknown as { __openedUrls: string[] }).__openedUrls ?? []);

/** A setting with several choices shows its value on one line and opens on a press. */
const open = async (page: Page, ...titles: string[]) => {
  for (const title of titles) await page.getByRole("heading", { level: 3, name: title }).click();
};

test.describe("loading the form", () => {
  test("fills every field from the stored profile", async ({ page, signInAs, db }) => {
    await signInAs("free");
    db.seed("profiles", [
      aProfile({
        display_name: "Sami",
        preferred_dialect: "Egyptian",
        proficiency_level: "elementary",
        weekly_goal: "serious",
        show_on_leaderboard: false,
        learning_reason: "Travel",
        interests: ["food", "sports"],
      }),
    ]);

    await page.goto("/settings");

    await expect(page.getByLabel("الاسم الظاهر")).toHaveValue("Sami");
    // Each row says its value before anything is opened.
    const row = (title: string) => page.locator("section").filter({ has: page.getByRole("heading", { level: 3, name: title }) });
    await expect(row("لهجتك")).toContainText("مصري");
    await expect(row("مستواك في الإنجليزية")).toContainText("ابتدائي");
    await expect(row("الهدف الأسبوعي")).toContainText("جاد");
    await expect(row("مواضيع تهمك")).toContainText("موضوعان");

    await open(page, "لهجتك", "لماذا تتعلم الإنجليزية؟", "مواضيع تهمك");
    await expect(page.getByRole("button", { name: /مصري/ })).toHaveAttribute("aria-pressed", "true");
    // Stored as a label, selected by id — the round trip through
    // reasonIdFromLabel is what makes an edit possible rather than a re-pick.
    await expect(page.getByRole("button", { name: "السفر", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByRole("button", { name: /الطعام والسفر/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  test("falls back to sensible defaults for a profile with nothing set", async ({
    page,
    signInAs,
    db,
  }) => {
    await signInAs("free");
    db.seed("profiles", [
      aProfile({
        display_name: null,
        preferred_dialect: null,
        proficiency_level: null,
        weekly_goal: null,
        learning_reason: null,
        interests: null,
      }),
    ]);

    await page.goto("/settings");

    await expect(page.getByLabel("الاسم الظاهر")).toHaveValue("");
    await open(page, "لهجتك");
    await expect(page.getByRole("button", { name: /خليجي/ })).toHaveAttribute("aria-pressed", "true");
  });

  test("sends a signed-out visitor to sign in", async ({ page, signInAs }) => {
    await signInAs("anonymous");
    await page.goto("/settings");

    await expect(page).toHaveURL(/\/auth$/);
  });
});

test.describe("saving", () => {
  test.beforeEach(async ({ signInAs, db }) => {
    await signInAs("free");
    db.seed("profiles", [aProfile()]);
  });

  test("writes every edited field", async ({ page, db }) => {
    await page.goto("/settings");

    await expect(page.getByRole("button", { name: "حفظ التغييرات" })).toHaveCount(0);
    await page.getByLabel("الاسم الظاهر").fill("Layla");
    await open(page, "لهجتك", "مستواك في الإنجليزية", "الهدف الأسبوعي", "لماذا تتعلم الإنجليزية؟");
    await page.getByRole("button", { name: /مصري/ }).click();
    await page.getByRole("button", { name: /ابتدائي/ }).click();
    await page.getByRole("button", { name: /مكثّف/ }).click();
    await page.getByRole("button", { name: /العمل/ }).click();
    await page.getByRole("button", { name: "حفظ التغييرات" }).click();

    await expect(page.getByText(/تم حفظ الإعدادات/)).toBeVisible();

    const profile = db.rows("profiles")[0];
    expect(profile.display_name).toBe("Layla");
    expect(profile.preferred_dialect).toBe("Egyptian");
    expect(profile.proficiency_level).toBe("elementary");
    expect(profile.weekly_goal).toBe("intensive");
    expect(profile.learning_reason).toBe("Work");
    // Saved, so there is nothing left to save.
    await expect(page.getByRole("button", { name: "حفظ التغييرات" })).toHaveCount(0);
  });

  test("stores a blank display name as null rather than an empty string", async ({ page, db }) => {
    db.seed("profiles", [aProfile({ display_name: "Sami" })]);
    await page.goto("/settings");

    await page.getByLabel("الاسم الظاهر").fill("   ");
    await page.getByRole("button", { name: "حفظ التغييرات" }).click();
    await expect(page.getByText(/تم حفظ الإعدادات/)).toBeVisible();

    // The leaderboard falls back to the email prefix on null; an empty string
    // would render a nameless row instead.
    expect(db.rows("profiles")[0].display_name).toBeNull();
  });

  test("keeps the weekly targets in step with the goal", async ({ page, db }) => {
    await page.goto("/settings");

    await open(page, "الهدف الأسبوعي");
    await page.getByRole("button", { name: /مكثّف/ }).click();
    await page.getByRole("button", { name: "حفظ التغييرات" }).click();
    await expect(page.getByText(/تم حفظ الإعدادات/)).toBeVisible();

    // Changing the goal here has to move the numbers the home ring measures
    // against, or the label and the progress bar disagree.
    const goal = db.rows("weekly_goals")[0];
    expect(Number(goal.target_reviews)).toBe(150);
    expect(Number(goal.target_xp)).toBe(750);
  });

  test("turns leaderboard visibility off", async ({ page, db }) => {
    db.seed("profiles", [aProfile({ show_on_leaderboard: true })]);
    await page.goto("/settings");

    await page
      .locator("section")
      .filter({ hasText: "أظهرني في لوحة الصدارة" })
      .getByRole("switch")
      .click();
    await page.getByRole("button", { name: "حفظ التغييرات" }).click();
    await expect(page.getByText(/تم حفظ الإعدادات/)).toBeVisible();

    // This one is a privacy setting: failing to persist it publishes a name the
    // learner asked to hide.
    expect(db.rows("profiles")[0].show_on_leaderboard).toBe(false);
  });

  test("reports a failed save instead of claiming success", async ({
    page,
    db,
    expectConsoleErrors,
  }) => {
    expectConsoleErrors([/.*/]);
    await page.goto("/settings");

    await page.getByLabel("الاسم الظاهر").fill("Layla");
    db.failWrites("profiles", 500);
    await page.getByRole("button", { name: "حفظ التغييرات" }).click();

    await expect(page.getByText(/تعذّر حفظ الإعدادات/)).toBeVisible();
    await expect(page.getByText(/تم حفظ الإعدادات/)).toHaveCount(0);
  });

  test("offers only the three supported dialects and saves Yemeni", async ({ page, db }) => {
    await page.goto("/settings");
    await open(page, "لهجتك");

    await expect(page.getByRole("button", { name: /خليجي/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /مصري/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /يمني/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /كويتي/ })).toHaveCount(0);

    await page.getByRole("button", { name: /يمني/ }).click();
    await page.getByRole("button", { name: "حفظ التغييرات" }).click();
    await expect(page.getByText(/تم حفظ الإعدادات/)).toBeVisible();

    expect(db.rows("profiles")[0].preferred_dialect).toBe("Yemeni");
  });

  test("normalizes a legacy Gulf sub-dialect profile to Gulf on load and save", async ({
    page,
    db,
  }) => {
    db.seed("profiles", [aProfile({ preferred_dialect: "Kuwaiti" })]);
    await page.goto("/settings");
    await open(page, "لهجتك");

    await expect(page.getByRole("button", { name: /خليجي/ })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "حفظ التغييرات" }).click();
    await expect(page.getByText(/تم حفظ الإعدادات/)).toBeVisible();

    expect(db.rows("profiles")[0].preferred_dialect).toBe("Gulf");
  });
});

test.describe("the page itself", () => {
  test.beforeEach(async ({ signInAs, db }) => {
    await signInAs("free");
    db.seed("profiles", [aProfile({ display_name: "Sami" })]);
  });

  test("asks before leaving with unsaved changes @phone", async ({ page }) => {
    await page.goto("/settings");
    await page.getByLabel("الاسم الظاهر").fill("Layla");
    await page.getByRole("navigation", { name: "التنقل الرئيسي" }).getByRole("link", { name: "أنا" }).click();

    await expect(page.getByRole("alertdialog")).toContainText("أتخرج دون حفظ؟");
    await page.getByRole("button", { name: "ابقَ هنا" }).click();
    await expect(page.getByLabel("الاسم الظاهر")).toHaveValue("Layla");
    await expect(page.getByRole("button", { name: "حفظ التغييرات" })).toBeInViewport();
  });

  test("never offers to save defaults over a profile it could not read", async ({ page, db, expectConsoleErrors }) => {
    expectConsoleErrors([/.*/]);
    db.failAlways("profiles", 500);
    await page.goto("/settings");

    await expect(page.getByText("تعذّر تحميل إعداداتك")).toBeVisible();
    await expect(page.getByLabel("الاسم الظاهر")).toHaveCount(0);
  });

  test("shows what the tutor remembers and forgets it on request", async ({ page, db }) => {
    db.seed("learner_ai_memory", [
      {
        user_id: TEST_USER_ID,
        dialect: "Gulf",
        summary: "يخلط بين since وfor، ويفهم بالأمثلة أسرع.",
        open_questions: ["متى نحذف the؟"],
        turns_seen: 8,
        updated_at: "2026-12-20T09:00:00Z",
      },
    ]);
    await page.goto("/settings");
    await open(page, "ما يتذكّره المعلّم عنك");
    await expect(page.getByText(/يخلط بين since/)).toBeVisible();

    await page.getByRole("button", { name: "احذف الملاحظات" }).click();
    await page.getByRole("button", { name: "احذفها" }).click();
    await expect(page.getByText(/لا ملاحظات بعد/)).toBeVisible();
    expect(db.rows("learner_ai_memory")).toHaveLength(0);
  });

  test("deletes the account only after the word is typed, then lands signed out on the home page @phone", async ({ page, backend }) => {
    backend.stubFunction("delete-account", { deleted: true, subscriptions_cancelled: 0 });
    await page.goto("/settings");
    await page.getByRole("button", { name: "احذف حسابي" }).click();

    const confirm = page.getByRole("button", { name: "احذف حسابي نهائياً" });
    await expect(confirm).toBeDisabled();
    await page.getByLabel("اكتب «حذف» للتأكيد").fill("حذف");
    await confirm.click();

    await expect(page.getByRole("button", { name: /انضم للتجربة/ })).toBeVisible();
    expect(backend.lastCallTo("delete-account")?.body).toEqual({ confirm: "DELETE" });
  });
});

test.describe("review preferences", () => {
  test.beforeEach(async ({ signInAs, db }) => {
    await signInAs("free");
    db.seed("profiles", [aProfile()]);
  });

  test("clearing leeches resets both personal decks", async ({ page, db }) => {
    db.seed("user_vocabulary", [
      aUserVocabulary({ id: vocabId(0), is_leech: true, lapses: 9, production_lapses: 4 }),
    ]);
    db.seed("user_phrases", [aUserPhrase({ id: phraseId(0), is_leech: true, lapses: 8 })]);

    await page.goto("/settings");
    await page.getByRole("button", { name: "أزل كل علامات التعثر" }).click();
    await expect(page.getByText(/أزيلت كل علامات التعثر/)).toBeVisible();

    // Both decks, and the lapse counters too — clearing the flag but leaving
    // lapses at 9 re-flags the card on the very next miss.
    expect(db.rows("user_vocabulary")[0]).toMatchObject({
      is_leech: false,
      lapses: 0,
      production_lapses: 0,
    });
    expect(db.rows("user_phrases")[0]).toMatchObject({ is_leech: false, lapses: 0 });
  });

  test("the leech toggle persists across a reload", async ({ page }) => {
    await page.goto("/settings");

    // By the switch's own name, not by the row's styling: the Review
    // Preferences section also carries the recording-contribution switch.
    const toggle = () => page.getByRole("switch", { name: /البطاقات الصعبة/ });
    await expect(toggle()).toBeChecked();
    await toggle().click();

    await page.reload();
    await expect(toggle()).not.toBeChecked();
  });

  test("the word-families toggle persists across a reload", async ({ page }) => {
    await page.goto("/settings");

    const toggle = () => page.getByRole("switch", { name: /كلمات من نفس العائلة/ });
    // On by default: the footnote only appears when a family actually exists,
    // so it is quiet until it has something to say.
    await expect(toggle()).toBeChecked();
    await toggle().click();

    await page.reload();
    await expect(toggle()).not.toBeChecked();
  });
});

test.describe("the subscription panel in settings", () => {
  test("a free learner is pointed at the plans", async ({ page, signInAs, db }) => {
    await signInAs("free");
    db.seed("profiles", [aProfile()]);

    await page.goto("/settings");
    await expect(page.getByText("الباقة المجانية")).toBeVisible();

    await page.getByRole("button", { name: "عرض الباقات" }).click();
    await expect(page).toHaveURL(/\/pricing$/);
  });

  test("a subscriber gets the billing portal instead", async ({ page, signInAs, backend, db }) => {
    await signInAs("standard");
    db.seed("profiles", [aProfile()]);
    backend.stubFunction("customer-portal", { url: "https://billing.stripe.com/session/abc" });

    await page.goto("/settings");
    await expect(page.getByText(/الباقة الفعّالة: القياسية/)).toBeVisible();

    await page.getByRole("button", { name: "إدارة الاشتراك" }).click();

    await expect
      .poll(() => openedUrls(page))
      .toContain("https://billing.stripe.com/session/abc");
  });

  test("says so when the portal cannot be opened", async ({
    page,
    signInAs,
    backend,
    db,
    expectConsoleErrors,
  }) => {
    expectConsoleErrors([/.*/]);
    await signInAs("allin");
    db.seed("profiles", [aProfile()]);
    backend.stubFunctionFailure("customer-portal");

    await page.goto("/settings");
    await page.getByRole("button", { name: "إدارة الاشتراك" }).click();

    // Silently doing nothing here reads as a broken button on the one screen
    // where a learner is trying to stop being charged.
    await expect(page.getByText(/تعذّر فتح بوابة الاشتراك/)).toBeVisible();
  });
});

test.describe("pricing", () => {
  test("shows all three plans", async ({ page, signInAs }) => {
    await signInAs("free");
    await page.goto("/pricing");

    await expect(page.getByRole("heading", { name: /اختر باقتك/ })).toBeVisible();
    await expect(page.getByText("مجاني", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "اشترك" })).toHaveCount(2);
  });

  test("starts checkout for the tier that was clicked", async ({ page, signInAs, backend }) => {
    await signInAs("free");
    backend.stubFunction("create-checkout", { url: "https://checkout.stripe.com/pay/allin" });

    await page.goto("/pricing");
    await page.getByRole("button", { name: "اشترك" }).last().click();

    await expect.poll(() => backend.callsTo("create-checkout").length).toBe(1);
    // The tier is the whole content of the request — sending the wrong one
    // charges the learner for a plan they did not choose.
    expect(backend.lastCallTo("create-checkout")?.body).toMatchObject({ tier: "allin" });
    await expect
      .poll(() => openedUrls(page))
      .toContain("https://checkout.stripe.com/pay/allin");
  });

  test("marks the plan the learner is already on", async ({ page, signInAs }) => {
    await signInAs("standard");
    await page.goto("/pricing");

    await expect(page.getByText("باقتك", { exact: true })).toBeVisible();
    await expect(page.getByText(/أنت على باقة/)).toBeVisible();
    // No second charge offered for the plan they already have.
    await expect(page.getByRole("button", { name: "اشترك" })).toHaveCount(1);
  });

  test("sends a signed-out visitor to sign up rather than to Stripe", async ({
    page,
    signInAs,
    backend,
  }) => {
    await signInAs("anonymous");
    await page.goto("/pricing");

    await page.getByRole("button", { name: "أنشئ حساباً للاشتراك" }).first().click();

    await expect(page).toHaveURL(/\/auth$/);
    expect(backend.callsTo("create-checkout")).toHaveLength(0);
  });

  test("reports a checkout that could not be started", async ({
    page,
    signInAs,
    backend,
    expectConsoleErrors,
  }) => {
    expectConsoleErrors([/.*/]);
    await signInAs("free");
    backend.stubFunctionFailure("create-checkout");

    await page.goto("/pricing");
    await page.getByRole("button", { name: "اشترك" }).first().click();

    await expect(page.getByText(/تعذّر بدء عملية الدفع/)).toBeVisible();
  });
});
