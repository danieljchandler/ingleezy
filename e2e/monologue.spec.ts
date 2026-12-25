import type { Page } from "@playwright/test";
import { expect, test } from "./support/fixtures";
import type { SupabaseBackend } from "../src/test/support/server/handler";
import { TEST_USER_ID } from "../src/test/support/factories";

/**
 * Talk for a minute. The browser's fake microphone beeps, so the recording,
 * the clock and the encoding are real; the server's answer is stubbed here and
 * tested in supabase/functions/_test/learner_tools_monologue_test.ts.
 */

const metrics = (over: Record<string, number | null> = {}) => ({
  durationSec: 42, wordCount: 58, wordsPerMinute: 83, fillerCount: 2, repetitionCount: 0,
  pauseCount: 5, longPauseCount: 1, pausesPerMinute: 7.1, meanRunWords: 9, ...over,
});

const answer = (over: Record<string, unknown> = {}) => ({
  attemptId: "take-1",
  transcript: "Every morning I wake up at seven and I drink a coffee with my mother",
  timingsAvailable: true,
  metrics: metrics(),
  feedback: {
    praise_ar: "رتّبت كلامك زين وكان واضح",
    corrections: [{ said: "I drink a coffee", better: "I have coffee", kind: "wrong_word", note_ar: "مع القهوة نقول have أكثر" }],
    better_version: "Every morning I wake up at seven and have coffee with my mother.",
    better_version_ar: "كل صباح أصحى سبع وأشرب قهوة مع أمي",
  },
  ...over,
});

async function talk(page: Page, backend: SupabaseBackend) {
  const before = backend.callsTo("learner-tools").length;
  await page.getByRole("button", { name: "ابدأ التسجيل" }).click();
  await expect(page.getByRole("timer")).toBeVisible();
  await page.waitForTimeout(1_500);
  await page.getByRole("button", { name: "أوقف التسجيل" }).click();
  await expect.poll(() => backend.callsTo("learner-tools").length).toBeGreaterThan(before);
}

test("answers a question, sees the figures and the fix, then beats them @phone", async ({ page, signInAs, backend, db }) => {
  await signInAs("free");
  db.seed("monologue_attempts", []);
  backend.stubFunction("learner-tools", answer());
  await page.goto("/monologue");
  await expect(page.getByText("سيظهر أول تسجيل لك هنا، لتقارن به ما بعده.")).toBeVisible();
  await page.getByRole("button", { name: /صباحك/ }).click();

  await expect(page.getByRole("heading", { name: "What do you do every morning?" })).toBeVisible();
  await expect(page.getByText(/فكّر في جوابك/)).toBeVisible();
  await talk(page, backend);
  const sent = backend.lastCallTo("learner-tools")?.body as Record<string, unknown>;
  expect(sent).toMatchObject({ action: "score_monologue", question: "What do you do every morning?" });
  expect(sent.durationMs).toBeGreaterThan(1_000);
  expect(String(sent.audioBase64).length).toBeGreaterThan(1_000);

  await expect(page.getByText("83", { exact: true })).toBeVisible();
  await expect(page.getByText("I have coffee", { exact: true })).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);

  backend.stubFunction("learner-tools", answer({ attemptId: "take-2", metrics: metrics({ wordsPerMinute: 104 }) }));
  await page.getByRole("button", { name: "قلها مرة أخرى" }).click();
  await talk(page, backend);
  const rate = page.getByRole("table").getByRole("row", { name: /كلمات في الدقيقة/ });
  await expect(rate).toContainText("83");
  await expect(rate).toContainText("104");
  await expect(rate).toContainText("أحسن");
});

test("keeps the recording when the connection drops, and sends it again", async ({ page, signInAs, backend, db, expectConsoleErrors }) => {
  expectConsoleErrors([/status of 50/]);
  await signInAs("free");
  db.seed("monologue_attempts", []);
  backend.stubFunctionFailure("learner-tools", 502, { error: "tool_failed" });
  await page.goto("/monologue");
  await page.getByRole("button", { name: /صباحك/ }).click();
  await talk(page, backend);
  const again = page.getByRole("button", { name: "أرسله مرة أخرى" });
  await expect(again).toBeVisible();
  backend.stubFunction("learner-tools", answer());
  await again.click();
  await expect(page.getByText("83", { exact: true })).toBeVisible();
});

test("asks for questions about the learner's interests only when told to", async ({ page, signInAs, backend, db }) => {
  await signInAs("free");
  db.seed("monologue_attempts", []);
  backend.stubFunction("learner-tools", {
    prompts: [{ topic_ar: "كرة القدم", topic_en: "Football", question_en: "Which team do you support?", question_ar: "أي فريق تشجّع؟", starters: ["I support..."] }],
  });
  await page.goto("/monologue");
  await expect(page.getByRole("button", { name: /صباحك/ })).toBeVisible();
  expect(backend.callsTo("learner-tools")).toHaveLength(0);
  await page.getByRole("button", { name: "أسئلة عن اهتماماتي" }).click();
  await page.getByRole("button", { name: /كرة القدم/ }).click();
  await expect(page.getByRole("heading", { name: "Which team do you support?" })).toBeVisible();
});

test("lists earlier takes, and says so when they cannot be read", async ({ page, signInAs, db, expectConsoleErrors }) => {
  expectConsoleErrors([/status of 50/]);
  await signInAs("free");
  db.seed("monologue_attempts", [
    { id: "old", user_id: TEST_USER_ID, dialect: "Gulf", prompt_text: "Tell me about your family.", duration_ms: 31_000, metrics: metrics({ wordsPerMinute: 64 }) },
  ]);
  await page.goto("/monologue");
  const row = page.getByRole("listitem").filter({ hasText: "Tell me about your family." });
  await expect(row).toContainText("64");
  await expect(row).toContainText("0:31");

  db.failAlways("monologue_attempts");
  await page.reload();
  await expect(page.getByText("تعذّر تحميل تسجيلاتك.")).toBeVisible({ timeout: 20_000 });
});
