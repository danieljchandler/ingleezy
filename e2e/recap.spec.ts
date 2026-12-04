import { expect, test } from "./support/fixtures";
import { streaming } from "../src/test/support/server/functions";

/**
 * The daily recap: offered from Today and the strip once yesterday has
 * something in it, run as a tutor session, and recorded when it ends so the
 * strip and the Today task both clear.
 */

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const SUMMARY = () => ({
  date: today(),
  windowDays: 1,
  hasContent: true,
  counts: { videos: 1, words: 2, lookups: 1, slips: 0, lessons: 0, stories: 0, chats: 0 },
  headline: "أمس: فيديو واحد، كلمتان جديدتان",
  firstVideo: "A long day",
  status: "ready",
});

const PLAN = () => ({
  ...SUMMARY(),
  version: 1,
  since: "x",
  until: "y",
  dialect: "Gulf",
  level: "A2",
  steps: ["yesterday", "recap"],
  videos: [],
  quiz: [],
  shadow: [],
  slips: [],
  lessons: [],
  stories: [],
  chats: [],
  challenge: null,
  openQuestions: [],
  marked: { saved: 2, lookedUp: 1 },
  stored: true,
});

test("the strip leads into the recap, and finishing it clears the strip", async ({ page, backend, signInAs }) => {
  await signInAs("standard");
  let completed = false;
  backend.stubFunction("daily-recap", ({ body }: { body: { action: string } }) => {
    switch (body.action) {
      case "summary":
        return { ...SUMMARY(), status: completed ? "completed" : "ready" };
      case "plan":
        return PLAN();
      case "complete":
        completed = true;
        return { stored: true, date: today() };
      default:
        return streaming("You watched ", "A long day yesterday.");
    }
  });

  await page.goto("/today");
  const nudge = page.getByTestId("recap-nudge");
  await expect(nudge).toContainText("أمس: فيديو واحد، كلمتان جديدتان");
  await nudge.getByRole("link", { name: /راجع/ }).click();

  await expect(page).toHaveURL(/\/recap$/);
  await expect(page.getByText("You watched A long day yesterday.")).toBeVisible();
  await expect(page.getByTestId("recap-nudge")).toHaveCount(0);

  await page.getByRole("button", { name: "انتقل إلى الخطوة التالية" }).click();
  await expect(page.getByTestId("recap-tutor-message")).toHaveCount(2);
  await page.getByRole("button", { name: "أنهِ الجلسة" }).click();
  await expect(page.getByTestId("recap-summary")).toBeVisible();

  await expect.poll(() => backend.lastCallTo("daily-recap")?.body).toMatchObject({
    action: "complete",
    outcome: { stepsDone: ["yesterday", "recap"] },
  });

  // Clicked straight through without answering anything: no XP for that.
  expect(backend.rpcCallsTo("award_xp")).toHaveLength(0);

  await page.getByRole("link", { name: "عُد إلى اليوم" }).first().click();
  await expect(page).toHaveURL(/\/today$/);
  await expect(page.getByTestId("recap-nudge")).toHaveCount(0);
});

test("a recap the learner takes part in earns its XP once", async ({ page, backend, signInAs }) => {
  await signInAs("standard");
  backend.stubFunction("daily-recap", ({ body }: { body: { action: string } }) => {
    if (body.action === "summary") return SUMMARY();
    if (body.action === "plan") return PLAN();
    if (body.action === "complete") return { stored: true, date: today() };
    return streaming("Tell me about it.");
  });
  backend.stubRpc("award_xp", { total_xp: 25, level: 1, awarded: 25 });

  await page.goto("/recap");
  await expect(page.getByText("Tell me about it.")).toBeVisible();
  await page.getByLabel("إجابتك").fill("I watched a video about a long day.");
  await page.getByRole("button", { name: "أرسل" }).click();
  await expect(page.getByTestId("recap-tutor-message")).toHaveCount(2);
  await page.getByRole("button", { name: /الخطوة التالية|تابع/ }).click();
  await expect(page.getByTestId("recap-tutor-message")).toHaveCount(3);
  await page.getByRole("button", { name: "أنهِ الجلسة" }).click();

  await expect.poll(() => backend.rpcCallsTo("award_xp").length).toBe(1);
  expect(backend.rpcCallsTo("award_xp")[0].args).toMatchObject({ _amount: 25 });
  // Every turn and the completion asked about the plan's day.
  for (const call of backend.callsTo("daily-recap").filter((c) => (c.body as { action: string }).action !== "summary")) {
    expect((call.body as { localDate: string }).localDate).toBe(today());
  }
});

test("with nothing to go over there is no strip, and the page says why", async ({ page, signInAs }) => {
  await signInAs("standard");
  // The default stub: an empty summary and a 422 nothing_to_recap plan.
  await page.goto("/today");
  await expect(page.getByRole("heading").first()).toBeVisible();
  await expect(page.getByTestId("recap-nudge")).toHaveCount(0);

  await page.goto("/recap");
  await expect(page.getByTestId("recap-error")).toBeVisible();
  await expect(page.getByTestId("recap-error").getByRole("link", { name: "شاهد مقطعاً" })).toHaveAttribute("href", "/discover");
});
