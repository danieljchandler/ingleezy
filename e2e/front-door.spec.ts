import { expect, test } from "./support/fixtures";
import { expectPhoneSafe } from "./support/phoneChecks";
import { aDiscoverVideo, anInviteCode, aProfile, aRole, aUserXp, TEST_USER_ID, videoId } from "../src/test/support/factories";

/**
 * How someone new gets in: the landing page's sample lesson, the links that
 * open sign-up, asking for a code, and the admin's side of that request. Then
 * the two things a learner sends to a friend, a clip and a race.
 */

test.describe("a visitor with no account", () => {
  test.beforeEach(async ({ signInAs }) => signInAs("anonymous"));

  test("tries three lines in their dialect and ends at sign-up @phone", async ({ page }) => {
    await page.goto("/");
    const lesson = page.getByRole("region", { name: "جرّب الآن، دون حساب" });
    await lesson.getByRole("button", { name: "مصري" }).click();
    await lesson.getByRole("button", { name: "Wanna" }).click();
    await expect(lesson.getByText("عايز نشرب قهوة؟")).toBeVisible();
    await expectPhoneSafe(page);

    await lesson.getByRole("button", { name: "التالي" }).click();
    for (let line = 1; line < 3; line++) {
      await page.getByRole("button", { name: "أظهر المعنى" }).click();
      await page.getByRole("button", { name: "التالي" }).click();
    }
    await page.getByRole("button", { name: "حقك عليا" }).click();
    await expect(page.getByText(/^صحيح\./)).toBeVisible();
    await page.getByRole("button", { name: "أنشئ حساباً لتكمل" }).click();

    await expect(page).toHaveURL(/\/auth\?mode=signup$/);
    await expect(page.getByLabel(/رمز الدعوة/)).toBeVisible();
  });

  test("an invitation link fills in its code", async ({ page }) => {
    await page.goto("/auth?invite=welcome22");
    await expect(page.getByLabel(/رمز الدعوة/)).toHaveValue("WELCOME22");
  });

  test("asks for an invite, and the friend who sent them is noted @phone", async ({ page, db }) => {
    await page.goto("/?ref=FRIEND77");
    await page.getByRole("button", { name: /انضم للتجربة/ }).first().click();

    await page.getByRole("button", { name: "اطلب دعوة" }).click();
    await expect(page.getByText("اكتب بريدك هنا أولاً لنرسل إليه الرمز")).toBeVisible();
    expect(db.rows("invite_requests")).toHaveLength(0);

    await page.getByLabel(/البريد الإلكتروني/).fill("new@example.com");
    await page.getByRole("button", { name: "اطلب دعوة" }).click();
    await expect(page.getByText(/سجّلنا طلبك/)).toBeVisible();
    expect(db.rows("invite_requests")).toMatchObject([{ email: "new@example.com", referral_code: "FRIEND77" }]);
    await expectPhoneSafe(page);
  });

  test("sees the Google button only when Google sign-in is on", async ({ page, backend }) => {
    await page.goto("/auth");
    await expect(page.getByRole("button", { name: "تسجيل الدخول", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /Google/ })).toHaveCount(0);

    backend.googleSignIn = true;
    await page.reload();
    await expect(page.getByRole("button", { name: /Google/ })).toBeVisible();
  });
});

test("an admin answers a request with a code to send", async ({ page, signInAs, db }) => {
  await signInAs("admin");
  db.seed("user_roles", [aRole("admin")]);
  db.seed("invite_codes", [anInviteCode()]);
  db.seed("invite_requests", [
    { id: "00000000-0000-4000-8000-00000000aaaa", email: "new@example.com", referral_code: "FRIEND77", invite_code_id: null, invited_at: null, created_at: new Date().toISOString() },
  ]);
  await page.goto("/admin/invite-codes");

  await page.getByRole("button", { name: "Make a code" }).click();
  const mail = page.getByRole("link", { name: "Email it" });
  await expect(mail).toHaveAttribute("href", /^mailto:new%40example\.com\?.*INVITED234/);

  await page.getByRole("button", { name: "Remove request from new@example.com" }).click();
  await expect(page.getByText("Nobody is waiting.")).toBeVisible();
  expect(db.rows("invite_requests")).toHaveLength(0);
});

test("a learner shares a clip by its own address @phone", async ({ page, signInAs, db }) => {
  await signInAs("free");
  db.seed("profiles", [aProfile()]);
  db.seed("discover_videos", [aDiscoverVideo({ id: videoId(0), title: "Ordering coffee", published: true })]);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async (link: unknown) => { (window as unknown as { shared: unknown }).shared = link; },
    });
  });
  await page.goto(`/discover/${videoId(0)}?t=4000`);
  await page.getByRole("button", { name: "شارك المقطع" }).click();

  const shared = await page.evaluate(() => (window as unknown as { shared: { title: string; url: string } }).shared);
  expect(shared.title).toBe("Ordering coffee");
  expect(new URL(shared.url).pathname + new URL(shared.url).search).toBe(`/discover/${videoId(0)}`);
});

test("a race starts when it is accepted, and says who won @phone", async ({ page, signInAs, db }) => {
  const friend = "00000000-0000-4000-8000-0000000000a1";
  const race = (id: number, over: Record<string, unknown>) => ({
    id: `aaaaaaaa-1111-4000-8000-00000000000${id}`,
    challenger_id: friend, challenged_id: TEST_USER_ID, status: "pending", challenge_type: "xp",
    target_xp: 100, duration_days: 7, challenger_progress: 0, challenged_progress: 0, winner_id: null, completed_at: null,
    expires_at: new Date(Date.now() + 7 * 864e5).toISOString(), created_at: new Date().toISOString(), ...over,
  });
  await signInAs("free");
  db.seed("user_follows", [{ id: "eeeeeeee-0000-4000-8000-000000000001", follower_id: TEST_USER_ID, following_id: friend, created_at: new Date().toISOString() }]);
  db.seed("profiles", [aProfile()]);
  db.seed("leaderboard_profiles", [{ user_id: friend, display_name: "Layla", avatar_url: null, institution_id: null, custom_institution: null, show_institution: true }]);
  db.seed("user_xp", [aUserXp(), aUserXp({ user_id: friend })]);
  db.seed("review_streaks", []);
  db.seed("challenges", [
    race(1, {}),
    race(2, { status: "completed", winner_id: TEST_USER_ID, challenged_progress: 100, challenger_progress: 40, completed_at: new Date().toISOString() }),
  ]);
  await page.goto("/friends");

  await expect(page.getByText("فزت بالسباق!")).toBeVisible();
  await page.getByRole("button", { name: /^(اقبل|قبول)/ }).click();
  await expect(page.getByText("تحديات واردة")).toHaveCount(0);
  expect(db.rows("challenges").find((r) => String(r.id).endsWith("1"))?.status).toBe("active");
  await expectPhoneSafe(page);
});
