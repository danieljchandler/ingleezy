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

  await page.getByRole("link", { name: "عُد إلى اليوم" }).first().click();
  await expect(page).toHaveURL(/\/today$/);
  await expect(page.getByTestId("recap-nudge")).toHaveCount(0);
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
