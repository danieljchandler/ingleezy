import { expect, test } from "./support/fixtures";
import { expectPhoneSafe } from "./support/phoneChecks";
import { aDiscoverVideo, videoId } from "../src/test/support/factories";
import type { MemoryDb } from "../src/test/support/postgrest/store";
import type { SupabaseBackend } from "../src/test/support/server/handler";

/**
 * The clips feed: a vertical feed of real English clips, now the front door (`/`).
 *
 * Today moved to /today, and /feed redirects to /. What these tests hold in
 * place is that the feed stays a feed: content first, the tools applied to that
 * content rather than listed somewhere else, signed-out visitors still see the
 * landing page, and — the failure mode that would actually sink this format —
 * an empty state that still gives the learner somewhere to go.
 */

function seedFeed(db: MemoryDb, backend: SupabaseBackend, count = 2) {
  const videos = Array.from({ length: count }, (_, i) =>
    aDiscoverVideo({
      id: videoId(i),
      title: i === 0 ? "I'm not gonna lie — that was rough." : `Clip ${i}`,
      title_arabic: i === 0 ? "ما راح أكذب عليك — كانت صعبة." : null,
      duration_seconds: 192,
    }),
  );
  db.seed("discover_videos", videos);
  backend.stubFunction("discover-feed", {
    items: videos.map((v) => ({
      video_id: v.id,
      score: 1,
      comprehension: 0.8,
      reason: "match",
      bucket: "match",
    })),
    cold_start: false,
    seed: 1,
    active_dialect: "Gulf",
    cefr: null,
  });
}

test.describe("the feed", () => {
  test.beforeEach(async ({ signInAs }) => {
    await signInAs("free");
  });

  test("opens on the English, with the dialect underneath @phone", async ({ page, db, backend }) => {
    seedFeed(db, backend);

    await page.goto("/");

    // The English is the material. The Arabic rides along as help, the same
    // contract every other surface in the app uses.
    await expect(page.getByText("I'm not gonna lie — that was rough.")).toBeVisible();
    await expect(page.getByText("ما راح أكذب عليك — كانت صعبة.")).toBeVisible();
    await expectPhoneSafe(page);
  });

  test("puts the tools on the clip rather than in a menu", async ({ page, db, backend }) => {
    seedFeed(db, backend, 1);

    await page.goto("/");

    // This rail is the whole reason three hub screens could go away: "ask" and
    // "transcript" stopped being destinations you navigate to and then have to
    // feed with content, and became buttons on the content itself.
    await expect(page.getByRole("link", { name: "النص" }).first()).toBeVisible();
    const like = page.getByRole("button", { name: "أعجبني" }).first();
    await like.click();
    await expect(like).toHaveAttribute("aria-pressed", "true");
    // Asking opens the assistant over the clip instead of leaving it.
    await page.getByRole("button", { name: "اسأل" }).first().click();
    await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/$/);
    await expect(page.getByRole("dialog").or(page.getByRole("complementary")).first()).toBeVisible();
  });

  test("comes back to the clip it left, not to the top", async ({ page, db, backend }) => {
    seedFeed(db, backend, 3);
    db.seed("video_likes", []);
    db.seed("video_ratings", []);
    await page.goto("/");

    const third = page.getByRole("link", { name: "شغّل Clip 2" });
    await third.scrollIntoViewIfNeeded();
    await expect(third).toBeInViewport({ ratio: 0.9 });
    await third.click();
    await expect(page).toHaveURL(new RegExp(`/discover/${videoId(2)}`));

    await page.goBack();
    await expect(third).toBeInViewport({ ratio: 0.9 });
  });

  test("a failed load says so and offers another try", async ({ page, db, backend, expectConsoleErrors }) => {
    expectConsoleErrors([/.*/]);
    seedFeed(db, backend, 1);
    db.failAlways("discover_videos", 400);
    await page.goto("/");

    await expect(page.getByText("تعذّر تحميل المقاطع")).toBeVisible();
    await expect(page.getByText("لا توجد مقاطع جديدة الآن")).toHaveCount(0);

    db.clearFailure("discover_videos");
    await page.getByRole("button", { name: "حاول مرة أخرى" }).click();
    await expect(page.getByText("I'm not gonna lie — that was rough.")).toBeVisible();
  });

  test("offers a way out when there is nothing to watch @phone", async ({ page }) => {
    await page.goto("/");

    // The real risk of betting the home screen on a feed: a video app with no
    // videos is worse than a list. An empty feed must still hand over the two
    // things that work with no library behind them.
    await expect(page.getByText("لا توجد مقاطع جديدة الآن")).toBeVisible();
    await expect(page.getByRole("link", { name: "ارفع مقطعاً" })).toBeVisible();
    await expect(page.getByRole("link", { name: "اختر مهارة" })).toBeVisible();
    await expectPhoneSafe(page);
  });

  test("opens Today when tapping the streak chip", async ({ page, db, backend }) => {
    seedFeed(db, backend, 1);

    await page.goto("/");
    await page.getByRole("link", { name: /سلسلتك:/ }).click();

    await expect(page).toHaveURL(/\/today$/);
  });

  test("/feed redirects to / for old bookmarks", async ({ page, db, backend }) => {
    seedFeed(db, backend, 1);

    await page.goto("/feed");
    await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/$/);
  });

  test("shows the landing page on / when signed out @phone", async ({ page, signInAs }) => {
    await signInAs("anonymous");

    await page.goto("/");
    await expect(page.getByRole("button", { name: /انضم للتجربة/ })).toBeVisible();
    await expectPhoneSafe(page);
  });
});

test.describe("the dock", () => {
  test.beforeEach(async ({ signInAs }) => {
    await signInAs("free");
  });

  test("carries four tabs, with adding a clip in the feed's own header", async ({ page, db, backend }) => {
    seedFeed(db, backend, 1);
    await page.goto("/");

    const dock = page.getByRole("navigation", { name: "التنقل الرئيسي" });
    await expect(dock.getByRole("link")).toHaveCount(4);
    for (const name of ["المقاطع", "تعلّم", /^مراجعة/, "أنا"]) {
      await expect(dock.getByRole("link", { name })).toBeVisible();
    }
    await expect(page.getByRole("link", { name: "أضِف مقطعك" })).toHaveAttribute("href", "/add");
  });

  test("lights المقاطع on the front door", async ({ page }) => {
    await page.goto("/");

    await expect(
      page.getByRole("navigation", { name: "التنقل الرئيسي" }).getByRole("link", { name: "المقاطع" }),
    ).toHaveAttribute("aria-current", "page");
  });

  test("navigates to the library from the dock", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("navigation", { name: "التنقل الرئيسي" })
      .getByRole("link", { name: "تعلّم" }).click();

    await expect(page).toHaveURL(/\/library$/);
  });
});
