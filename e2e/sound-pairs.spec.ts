import type { Page } from "@playwright/test";
import { expect, test } from "./support/fixtures";
import type { MemoryDb } from "../src/test/support/postgrest/store";
import { CONTRASTS } from "../src/lib/perceptionPairs";

/**
 * Sound pairs. The word being played is known only to the ear, so the browser's
 * own voice is replaced by one that writes down what it was asked to say.
 */

async function recordVoice(page: Page, voices = ["en-US"]) {
  await page.addInitScript((langs) => {
    const said: string[] = [];
    Object.assign(window, { said });
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: {
        getVoices: () => langs.map((lang) => ({ lang })),
        addEventListener: () => {},
        cancel: () => {},
        speak: (u: { text: string; onstart?: () => void }) => {
          said.push(u.text);
          u.onstart?.();
        },
      },
    });
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      configurable: true,
      value: class {
        constructor(public text: string) {}
      },
    });
  }, voices);
}

const lastSaid = (page: Page) => page.evaluate(() => (window as unknown as { said: string[] }).said.at(-1) ?? "");

async function answer(page: Page, right: boolean) {
  const options = page.locator("button[lang=en]");
  await expect(options.first()).toBeEnabled();
  const heard = await lastSaid(page);
  const texts = await options.allInnerTexts();
  const index = texts.findIndex((t) => (t.trim() === heard) === right);
  await options.nth(index).click();
  return heard;
}

test("a visitor hears, chooses, is told at once, and the device remembers @phone", async ({ page, signInAs }) => {
  await signInAs("anonymous");
  await recordVoice(page);
  await page.goto("/sounds/pairs");
  const [first] = CONTRASTS;
  await page.getByRole("region", { name: "التالي" }).getByRole("button", { name: first.title }).click();
  await expect(page.getByRole("heading", { name: "أي كلمة سمعت؟" })).toBeVisible();

  const missed = await answer(page, false);
  await expect(page.getByText(`ليست هذه. سمعت ${missed}`)).toBeVisible();
  // After the answer the buttons play their own word, so the two can be compared.
  const other = page.locator("button[lang=en]").filter({ hasNotText: new RegExp(`^${missed}$`) });
  await other.click();
  const compared = (await other.innerText()).trim();
  await expect.poll(() => lastSaid(page)).toBe(compared);
  await page.getByRole("button", { name: "التالي" }).click();
  for (let i = 0; i < 9; i++) {
    await answer(page, true);
    await expect(page.getByText("إجابة صحيحة")).toBeVisible();
    await page.getByRole("button", { name: i < 8 ? "التالي" : "النتيجة" }).click();
  }
  await expect(page.getByRole("heading", { name: "ميّزت 9 من 10" })).toBeVisible();
  await expect(page.getByRole("button", { name: missed, exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByText(/90% صحيح/).first()).toBeVisible();
});

test("a device with no English voice says so and offers no answer", async ({ page, signInAs, allowConsoleErrors }) => {
  allowConsoleErrors();
  await signInAs("anonymous");
  await recordVoice(page, ["ar-SA"]);
  await page.goto("/sounds/pairs");
  await page.getByRole("region", { name: "التالي" }).getByRole("button").click();
  await expect(page.getByRole("alert")).toContainText("لا يوجد صوت الآن", { timeout: 10_000 });
  await expect(page.locator("button[lang=en]").first()).toBeDisabled();
});

const seedProgress = (db: MemoryDb) =>
  db.seed("user_perception_progress", [
    { user_id: "00000000-0000-4000-8000-000000000001", contrast_id: CONTRASTS[0].id, attempts: 80, correct: 78, seconds: 900, completed_at: new Date().toISOString() },
  ]);

test("a learner starts from the first pair not finished; a failed read is not a fresh start", async ({ page, signInAs, db, expectConsoleErrors }) => {
  expectConsoleErrors([/status of 50/]);
  await signInAs("free");
  seedProgress(db);
  await page.goto("/sounds/pairs");
  await expect(page.getByRole("region", { name: "التالي" }).getByRole("button", { name: CONTRASTS[1].title })).toBeVisible();
  await expect(page.getByRole("button", { name: `اكتملت: ${CONTRASTS[0].title}` })).toBeVisible();

  db.failAlways("user_perception_progress");
  await page.reload();
  await expect(page.getByText("تعذّر تحميل تقدّمك")).toBeVisible({ timeout: 20_000 });
});
