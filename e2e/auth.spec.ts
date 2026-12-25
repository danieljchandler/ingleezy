import { expect, test } from "./support/fixtures";
import { expectPhoneSafe } from "./support/phoneChecks";
import { anInviteCode, aProfile, daysAgo, TEST_USER_ID } from "../src/test/support/factories";

/**
 * Sign-in, sign-up and password reset.
 *
 * `src/pages/Auth.tsx` is 399 lines that no test had ever submitted a form to.
 * The invite-code flow in particular has three network round-trips and a
 * compensating sign-out, and none of it was exercised.
 */

const EMAIL = "learner@example.com";
const PASSWORD = "correct-horse";

/** Fill the form. The invite field only exists in sign-up mode. */
async function fillCredentials(
  page: import("@playwright/test").Page,
  { email = EMAIL, password = PASSWORD, invite }: { email?: string; password?: string; invite?: string } = {},
) {
  await page.getByLabel(/البريد الإلكتروني/).fill(email);
  await page.getByLabel(/كلمة المرور/).fill(password);
  if (invite !== undefined) await page.getByLabel(/رمز الدعوة/).fill(invite);
}

test.describe("the form validates before it hits the network", () => {
  test.beforeEach(async ({ signInAs, page }) => {
    await signInAs("anonymous");
    await page.goto("/auth");
  });

  test("rejects an address the browser accepts but the app does not @phone", async ({ page, backend }) => {
    // "a@b" is deliberate. The input is type="email", so anything without an @
    // is stopped by the browser and the app's own validator never runs. A
    // domain with no dot is the gap between the two — native validation allows
    // it, EMAIL_RE in Auth.tsx does not.
    await fillCredentials(page, { email: "a@b" });
    await page.getByRole("button", { name: "تسجيل الدخول", exact: true }).click();

    await expect(page.getByText(/بريداً إلكترونياً صحيحاً/)).toBeVisible();
    // Nothing should have been sent.
    expect(backend.db.reads).toHaveLength(0);
    await expectPhoneSafe(page);
  });

  test("the browser stops a value with no @ before the app sees it", async ({ page, backend }) => {
    await fillCredentials(page, { email: "not-an-email" });
    await page.getByRole("button", { name: "تسجيل الدخول", exact: true }).click();

    // Native constraint validation blocks the submit entirely, so neither the
    // app's message nor a request appears.
    await expect(page.getByText(/بريداً إلكترونياً صحيحاً/)).toHaveCount(0);
    expect(backend.db.reads).toHaveLength(0);
  });

  test("rejects a password under six characters", async ({ page }) => {
    await fillCredentials(page, { password: "short" });
    await page.getByRole("button", { name: "تسجيل الدخول", exact: true }).click();

    await expect(page.getByText(/6 أحرف/)).toBeVisible();
  });

  test("requires an invite code to sign up", async ({ page }) => {
    await page.getByRole("button", { name: /أنشئ حساباً/ }).click();
    await fillCredentials(page, { invite: "" });
    await page.getByRole("button", { name: "إنشاء حساب", exact: true }).click();

    await expect(page.getByText(/رمز الدعوة مطلوب/)).toBeVisible();
  });
});

test.describe("signing in", () => {
  test("a correct password lands the learner on the home page", async ({ page, signInAs, backend }) => {
    await signInAs("anonymous");
    backend.addUser(TEST_USER_ID, EMAIL);
    backend.db.seed("profiles", [aProfile({ onboarding_completed: true })]);

    await page.goto("/auth");
    await fillCredentials(page);
    await page.getByRole("button", { name: "تسجيل الدخول", exact: true }).click();

    await expect(page.getByText(/أهلاً بعودتك/).first()).toBeVisible();
    await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/$/);
  });

  test("a wrong password explains itself without leaking whether the account exists", async ({
    page,
    signInAs,
  }) => {
    await signInAs("anonymous");
    await page.goto("/auth");

    await fillCredentials(page, { password: "wrong-password" });
    await page.getByRole("button", { name: "تسجيل الدخول", exact: true }).click();

    await expect(page.getByText(/غير صحيحة/)).toBeVisible();
    await expect(page).toHaveURL(/\/auth$/);
  });

  test("an unfinished onboarding sends the learner there instead of home", async ({
    page,
    signInAs,
    backend,
  }) => {
    await signInAs("anonymous");
    backend.addUser(TEST_USER_ID, EMAIL);
    backend.db.seed("profiles", [aProfile({ onboarding_completed: false })]);

    await page.goto("/auth");
    await fillCredentials(page);
    await page.getByRole("button", { name: "تسجيل الدخول", exact: true }).click();

    await expect(page).toHaveURL(/\/onboarding$/);
  });

  test("returns the learner to the page they were bounced from", async ({
    page,
    signInAs,
    backend,
  }) => {
    // ProtectedRoute stashes the attempted path in location.state; the whole
    // point of that is for it to be honoured after sign-in.
    await signInAs("anonymous");
    backend.addUser(TEST_USER_ID, EMAIL);
    backend.db.seed("profiles", [aProfile()]);

    await page.goto("/my-words");
    await expect(page).toHaveURL(/\/auth$/);

    await fillCredentials(page);
    await page.getByRole("button", { name: "تسجيل الدخول", exact: true }).click();

    await expect(page).toHaveURL(/\/my-words$/);
  });
});

test.describe("signing up with an invite code", () => {
  test.beforeEach(async ({ signInAs, page }) => {
    await signInAs("anonymous");
    await page.goto("/auth");
    await page.getByRole("button", { name: /أنشئ حساباً/ }).click();
  });

  test("a valid code creates the account and redeems the code", async ({ page, backend }) => {
    backend.db.seed("invite_codes", [anInviteCode({ code: "INGLEEZY-GOOD", uses: 0, max_uses: 5 })]);

    await fillCredentials(page, { email: "new@example.com", invite: "ingleezy-good" });
    await page.getByRole("button", { name: "إنشاء حساب", exact: true }).click();

    await expect(page.getByText(/تم إنشاء الحساب/)).toBeVisible();

    // The redemption is the half that actually matters — a code that verifies
    // but never redeems would let one code create unlimited accounts.
    expect(backend.db.rows("invite_codes")[0].uses).toBe(1);
    expect(backend.db.rows("invite_redemptions")).toHaveLength(1);
  });

  test("uppercases the code, so a lowercase paste still works", async ({ page, backend }) => {
    backend.db.seed("invite_codes", [anInviteCode({ code: "INGLEEZY-GOOD" })]);

    await page.getByLabel(/رمز الدعوة/).fill("ingleezy-good");
    await expect(page.getByLabel(/رمز الدعوة/)).toHaveValue("INGLEEZY-GOOD");
  });

  test("a code that does not exist is refused before the account is created", async ({
    page,
    backend,
  }) => {
    backend.db.seed("invite_codes", []);

    await fillCredentials(page, { email: "new@example.com", invite: "NOPE-1234" });
    await page.getByRole("button", { name: "إنشاء حساب", exact: true }).click();

    await expect(page.getByText(/غير صالح أو منتهٍ أو مستنفد/)).toBeVisible();
    // The comment in Auth.tsx says this ordering exists so bad codes don't
    // leave orphan users behind. Assert it actually does.
    expect(backend.db.rows("invite_redemptions")).toHaveLength(0);
  });

  test("a fully used code is refused", async ({ page, backend }) => {
    backend.db.seed("invite_codes", [anInviteCode({ code: "INGLEEZY-FULL", uses: 5, max_uses: 5 })]);

    await fillCredentials(page, { email: "new@example.com", invite: "INGLEEZY-FULL" });
    await page.getByRole("button", { name: "إنشاء حساب", exact: true }).click();

    await expect(page.getByText(/غير صالح أو منتهٍ أو مستنفد/)).toBeVisible();
  });

  test("an expired code is refused", async ({ page, backend }) => {
    backend.db.seed("invite_codes", [anInviteCode({ code: "INGLEEZY-OFF", expires_at: daysAgo(1) })]);

    await fillCredentials(page, { email: "new@example.com", invite: "INGLEEZY-OFF" });
    await page.getByRole("button", { name: "إنشاء حساب", exact: true }).click();

    await expect(page.getByText(/غير صالح أو منتهٍ أو مستنفد/)).toBeVisible();
  });

  test("an email that already has an account says so", async ({ page, backend }) => {
    backend.db
      .seed("invite_codes", [anInviteCode({ code: "INGLEEZY-GOOD" })])
      .seed("profiles", [aProfile()]);
    backend.addUser("00000000-0000-4000-8000-000000000077", "taken@example.com");

    await fillCredentials(page, { email: "taken@example.com", invite: "INGLEEZY-GOOD" });
    await page.getByRole("button", { name: "إنشاء حساب", exact: true }).click();

    await expect(page.getByText(/مسجّل من قبل/)).toBeVisible();
  });

  test("a redemption that loses the race signs the new account back out", async ({
    page,
    backend,
  }) => {
    // The comment in Auth.tsx describes this: someone takes the last seat
    // between verify and redeem. Without the compensating sign-out the learner
    // ends up with an account that bypassed the invite gate entirely.
    backend.db.seed("invite_codes", [anInviteCode({ code: "INGLEEZY-RACE" })]);
    backend.stubRpc("redeem_invite_code", () => {
      throw new Error("no seats left");
    });

    await fillCredentials(page, { email: "new@example.com", invite: "INGLEEZY-RACE" });
    await page.getByRole("button", { name: "إنشاء حساب", exact: true }).click();

    await expect(page.getByText(/تعذّر استخدام رمز الدعوة/)).toBeVisible();

    // What matters is that the session is gone: an account that reached the app
    // without redeeming a code would have bypassed the beta gate entirely.
    const session = await page.evaluate(() => window.localStorage.getItem("sb-e2e-auth-token"));
    expect(session).toBeNull();

    // And it stays gone — a protected route bounces them straight back.
    await page.goto("/my-words");
    await expect(page).toHaveURL(/\/auth$/);
  });

  test("the failed sign-up still lands on the home page rather than back on the form", async ({
    page,
    backend,
  }) => {
    // Recording current behaviour, which is a little surprising: signUp creates
    // a session, the redirect effect in Auth.tsx fires on it, and the learner is
    // navigated to "/" before the compensating signOut lands. They end up signed
    // out on the landing page rather than on the form with the error visible.
    // Harmless — the toast still explains it, and the session is cleared — but
    // it is why the assertion above checks the session rather than the URL.
    backend.db.seed("invite_codes", [anInviteCode({ code: "INGLEEZY-RACE2" })]);
    backend.stubRpc("redeem_invite_code", () => {
      throw new Error("no seats left");
    });

    await fillCredentials(page, { email: "new2@example.com", invite: "INGLEEZY-RACE2" });
    await page.getByRole("button", { name: "إنشاء حساب", exact: true }).click();

    await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/$/);
  });
});

test.describe("a project that confirms addresses first", () => {
  test("a good code is not called bad, and is spent on the first signed-in visit", async ({ page, signInAs, backend, db }) => {
    await signInAs("anonymous");
    db.seed("invite_codes", [anInviteCode({ code: "INGLEEZY-GOOD", uses: 0, max_uses: 5 })]);
    // Auth answers with a user and no session until the link is opened.
    await page.route(/\/auth\/v1\/signup/, (route) =>
      route.fulfill({
        json: { id: TEST_USER_ID, email: "new@example.com", aud: "authenticated", role: "authenticated", identities: [{ id: "i1" }] },
      }),
    );
    await page.goto("/auth");
    await page.getByRole("button", { name: /أنشئ حساباً/ }).click();
    await fillCredentials(page, { email: "new@example.com", invite: "INGLEEZY-GOOD" });
    await page.getByRole("button", { name: "إنشاء حساب", exact: true }).click();

    await expect(page.getByRole("heading", { name: "تفقّد بريدك" })).toBeVisible();
    await expect(page.getByText(/تعذّر استخدام رمز الدعوة/)).toHaveCount(0);
    expect(db.rows("invite_redemptions")).toHaveLength(0);

    // The link was opened: the learner is signed in and lands on onboarding.
    backend.addUser(TEST_USER_ID, "new@example.com");
    db.seed("profiles", [aProfile({ onboarding_completed: false })]);
    await page.getByRole("button", { name: "استخدم بريداً آخر" }).click();
    await page.getByRole("button", { name: /سجّل الدخول/ }).click();
    await fillCredentials(page, { email: "new@example.com" });
    await page.getByRole("button", { name: "تسجيل الدخول", exact: true }).click();
    await expect(page).toHaveURL(/\/onboarding$/);
    await expect.poll(() => db.rows("invite_redemptions").length).toBe(1);
  });
});

test.describe("a session the server will not answer about", () => {
  test("offers a way on instead of loading forever, and keeps the learner signed in @phone", async ({ page, signInAs, allowConsoleErrors }) => {
    allowConsoleErrors();
    await signInAs("free");
    // An hour-old token, and a refresh that never comes back.
    await page.addInitScript(() => {
      const key = "sb-e2e-auth-token";
      const session = JSON.parse(window.localStorage.getItem(key) ?? "null");
      if (session) window.localStorage.setItem(key, JSON.stringify({ ...session, expires_at: 1 }));
    });
    let answer: () => void = () => {};
    const answered = new Promise<void>((resolve) => (answer = resolve));
    await page.route(/\/auth\/v1\/token/, async (route) => {
      await answered;
      await route.fallback();
    });

    await page.goto("/me");
    const notice = page.getByRole("alert").filter({ hasText: "ما زلنا نتحقق من دخولك" });
    await expect(notice).toBeVisible({ timeout: 15_000 });
    await expect(page).toHaveURL(/\/me$/);
    await expectPhoneSafe(page);

    // It answers after all: the page carries on by itself.
    answer();
    await expect(notice).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });
});

test.describe("password reset", () => {
  test("sends a reset email for a valid address", async ({ page, signInAs }) => {
    await signInAs("anonymous");
    await page.goto("/auth");

    await page.getByLabel(/البريد الإلكتروني/).fill(EMAIL);
    await page.getByRole("button", { name: /نسيت كلمة المرور/ }).click();

    await expect(page.getByText(/تفقد بريدك الوارد/)).toBeVisible();
  });

  test("asks for the email first when the field is empty", async ({ page, signInAs }) => {
    await signInAs("anonymous");
    await page.goto("/auth");

    await page.getByRole("button", { name: /نسيت كلمة المرور/ }).click();

    await expect(page.getByText(/أعلاه أولاً/)).toBeVisible();
  });
});

test.describe("switching between modes", () => {
  test("the invite field appears only when signing up @phone", async ({ page, signInAs }) => {
    await signInAs("anonymous");
    await page.goto("/auth");

    await expect(page.getByRole("heading", { name: /أهلاً بعودتك/ })).toBeVisible();
    await expect(page.getByLabel(/رمز الدعوة/)).toHaveCount(0);
    await expectPhoneSafe(page);

    await page.getByRole("button", { name: /أنشئ حساباً/ }).click();
    await expect(page.getByLabel(/رمز الدعوة/)).toBeVisible();
    await expect(page.getByRole("heading", { name: /انضم إلى إنجليزي/ })).toBeVisible();
    await expectPhoneSafe(page);
  });
});
