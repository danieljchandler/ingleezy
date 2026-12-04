import { expect, test } from "./support/fixtures";
import { streaming } from "../src/test/support/server/functions";
import { aDiscoverVideo, videoId } from "../src/test/support/factories";
import type { MemoryDb } from "../src/test/support/postgrest/store";

/**
 * Finishing a clip offers the debrief: a short tutor session over what was
 * said, the words saved or looked up, and a line to say aloud.
 *
 * The card sits under the transcript of an English clip, and only an English
 * clip: a bridged Arabic video has no English lines to be quizzed on. The
 * session itself is pinned at the seams the client owns: the plan request,
 * the quiz inside the thread, and what the tutor is told the quiz came to.
 */

const LINES = [
  { id: "l0", english: "I'm so tired today.", arabic: "أنا تعبان اليوم.", startMs: 1000, endMs: 3000, tokens: [] },
  { id: "l1", english: "See you later!", arabic: "أشوفك بعدين!", startMs: 3000, endMs: 5000, tokens: [] },
];

const PLAN = {
  video: { id: videoId(0), title: "A long day", dialect: "Gulf", cefrLevel: "A2" },
  level: "A2",
  steps: ["gist", "words", "recap"],
  quiz: [
    {
      id: "q1",
      english: "tired",
      arabic: "تعبان",
      source: "saved",
      options: ["تعبان", "جوعان", "زعلان"],
      answerIndex: 0,
      sentence: "I'm so tired today.",
      sentenceArabic: "أنا تعبان اليوم.",
    },
  ],
  shadow: [],
  marked: { saved: 1, lookedUp: 0 },
  questionCount: 2,
  preparedNow: false,
};

function seedVideo(db: MemoryDb, lines: unknown[]) {
  db.seed("discover_videos", [aDiscoverVideo({ id: videoId(0), title: "A long day", transcript_lines: lines })]);
  db.seed("video_likes", []);
  db.seed("video_ratings", []);
  db.seed("user_vocabulary", []);
}

/**
 * Click the card where a learner sees it, between the sticky player and the
 * tools dock. Playwright's own scroll-into-view puts it under the player.
 */
async function openCard(card: import("@playwright/test").Locator) {
  await card.evaluate((el) => {
    const top = el.getBoundingClientRect().top + window.scrollY;
    window.scrollTo(0, Math.max(0, top - 450));
  });
  await card.click({ position: { x: 40, y: 20 } });
}

test.beforeEach(({ allowExternalHosts }) => {
  allowExternalHosts(["youtube.com"]);
});

test.describe("the way in", () => {
  test("an English clip offers its debrief under the transcript", async ({ page, db, signInAs }) => {
    await signInAs("standard");
    seedVideo(db, LINES);
    await page.goto(`/discover/${videoId(0)}`);

    const card = page.getByTestId("video-debrief-card");
    await expect(card).toBeVisible();
    await openCard(card);
    await expect(page).toHaveURL(new RegExp(`/debrief/${videoId(0)}$`));
    await expect(page.getByRole("heading", { name: "راجع المقطع" })).toBeVisible();
  });

  test("a bridged Arabic clip does not", async ({ page, db, signInAs }) => {
    await signInAs("standard");
    seedVideo(db, [{ id: "a0", arabic: "شلونك؟", translation: "How are you?", startMs: 0, endMs: 2000, tokens: [] }]);
    await page.goto(`/discover/${videoId(0)}`);

    await expect(page.getByText("شلونك؟")).toBeVisible();
    await expect(page.getByTestId("video-debrief-card")).toHaveCount(0);
  });

  test("a free learner sees it marked paid and lands on the paywall, not a session", async ({ page, db, backend, signInAs }) => {
    await signInAs("free");
    seedVideo(db, LINES);
    await page.goto(`/discover/${videoId(0)}`);

    await expect(page.getByTestId("video-debrief-card")).toContainText("مدفوعة");
    await openCard(page.getByTestId("video-debrief-card"));
    await expect(page.getByTestId("debrief-tutor-message")).toHaveCount(0);
    expect(backend.callsTo("video-debrief")).toHaveLength(0);
  });
});

test.describe("the session", () => {
  test.beforeEach(async ({ signInAs, db, backend }) => {
    await signInAs("standard");
    seedVideo(db, LINES);
    let turn = 0;
    backend.stubFunction("video-debrief", ({ body }: { body: { action: string } }) => {
      if (body.action === "plan") return PLAN;
      turn += 1;
      const replies = [
        ["What was the clip ", "about?"],
        ["Let's check your words."],
        ["You picked hungry for tired. ", "[[STEP_DONE]]"],
        ["Well done today."],
      ];
      return streaming(...(replies[turn - 1] ?? ["OK"]));
    });
  });

  test("runs the steps, quizzes the words and tells the tutor how it went", async ({ page, backend }) => {
    await page.goto(`/debrief/${videoId(0)}`);

    await expect(page.getByText("What was the clip about?")).toBeVisible();
    expect(backend.callsTo("video-debrief")[0].body).toEqual({ action: "plan", videoId: videoId(0), dialect: "Gulf" });

    await page.getByRole("button", { name: "انتقل إلى الخطوة التالية" }).click();
    const quiz = page.getByTestId("debrief-quiz-card");
    await expect(quiz).toBeVisible();
    await expect(quiz.getByText("I'm so tired today.")).toBeVisible();
    await expect(page.getByLabel("إجابتك")).toBeDisabled();

    await quiz.getByRole("button", { name: "جوعان" }).click();
    await expect(quiz.getByText("معناها: «تعبان».")).toBeVisible();
    await quiz.getByRole("button", { name: "أنهِ الاختبار" }).click();

    await expect(page.getByTestId("debrief-quiz-summary")).toContainText("0 من 1");
    await expect(page.getByText("You picked hungry for tired.")).toBeVisible();
    const told = backend.lastCallTo("video-debrief")?.body as { step: string; messages: Array<{ content: string }> };
    expect(told.step).toBe("words");
    expect(told.messages.at(-1)?.content).toContain("tired");

    await page.getByRole("button", { name: "تابع: الخلاصة" }).click();
    await expect(page.getByText("Well done today.")).toBeVisible();
    await page.getByRole("button", { name: "أنهِ الجلسة" }).click();
    await expect(page.getByTestId("debrief-summary")).toBeVisible();
  });
});

test("a clip with no English transcript says so", async ({ page, backend, signInAs, db }) => {
  await signInAs("standard");
  seedVideo(db, LINES);
  backend.stubFunctionFailure("video-debrief", 422, {
    error: "no_transcript",
    message: "لا يوجد نص إنجليزي لهذا الفيديو حتى الآن.",
  });
  await page.goto(`/debrief/${videoId(0)}`);
  await expect(page.getByTestId("debrief-error")).toContainText("لا يوجد نص إنجليزي لهذا الفيديو حتى الآن.");
});
