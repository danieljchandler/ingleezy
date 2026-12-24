import { expect, test, type Page } from "./support/fixtures";
import { aProfile, aUserXp } from "../src/test/support/factories";
import { streaming } from "../src/test/support/server/functions";

/**
 * The Ask AI panel has to leave the learner looking at whatever they asked
 * about. It's non-modal and only takes part of the screen, which means two
 * things that unit tests can't see: the page behind it is still on screen and
 * still clickable, and the panel doesn't cover the reading material.
 *
 * The dismiss-on-outside-click guard is the fragile one. Radix dismisses a
 * non-modal dialog on any outside pointerdown by default, so losing the guard
 * would silently restore the old "panel closes the moment you touch the page"
 * behaviour while every other test stayed green.
 */

const PASSAGE = {
  title: "في المقهى",
  titleEnglish: "At the cafe",
  passage: "رحت المقهى الصبح. طلبت قهوة.",
  passageEnglish: "I went to the cafe in the morning. I ordered a coffee.",
  lines: [
    { arabic: "رحت المقهى الصبح.", english: "I went to the cafe in the morning." },
    { arabic: "طلبت قهوة.", english: "I ordered a coffee." },
  ],
  vocabulary: [{ arabic: "مقهى", english: "cafe" }],
  questions: [
    {
      question: "Where did the writer go?",
      options: [
        { text: "To the cafe", correct: true },
        { text: "To the market", correct: false },
      ],
    },
  ],
};

const openPanel = async (page: Page) => {
  await page.getByRole("button", { name: "اسأل الذكاء", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
};

test.describe("Ask AI panel", () => {
  test.beforeEach(async ({ signInAs, backend, db }) => {
    await signInAs("free");
    db.seed("profiles", [aProfile()]);
    db.seed("reading_passages", []);
    db.seed("user_xp", [aUserXp()]);
    backend.stubFunction("reading-passage", { passage: PASSAGE });
  });

  test("leaves the page visible above it on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/reading");

    const heading = page.getByRole("heading", { name: /تمرين القراءة/ });
    await expect(heading).toBeVisible();

    await openPanel(page);

    // The panel peeks from the bottom, so the top of the page is untouched.
    const dialog = page.getByRole("dialog");
    const panel = (await dialog.boundingBox())!;
    expect(panel.y).toBeGreaterThan(844 * 0.35);
    await expect(heading).toBeInViewport();

    await page.screenshot({ path: "/tmp/ask-ai-mobile-peek.png" });
  });

  test("does not close when the page behind it is clicked", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/reading");
    await expect(page.getByRole("heading", { name: /تمرين القراءة/ })).toBeVisible();
    await openPanel(page);

    // Tapping the page is how you'd pause a video or pick another line. It must
    // not dismiss the panel.
    await page.getByRole("heading", { name: /تمرين القراءة/ }).click();

    await expect(page.getByRole("dialog")).toBeVisible();
  });

  test("expands and collapses between the two heights", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/reading");
    await expect(page.getByRole("heading", { name: /تمرين القراءة/ })).toBeVisible();
    await openPanel(page);

    const dialog = page.getByRole("dialog");
    const peekTop = (await dialog.boundingBox())!.y;

    await page.getByRole("button", { name: "كبّر اللوحة" }).click();
    await expect(page.getByRole("button", { name: "صغّر اللوحة" })).toBeVisible();
    const fullTop = (await dialog.boundingBox())!.y;
    expect(fullTop).toBeLessThan(peekTop);

    await page.screenshot({ path: "/tmp/ask-ai-mobile-full.png" });

    await page.getByRole("button", { name: "صغّر اللوحة" }).click();
    await expect(page.getByRole("button", { name: "كبّر اللوحة" })).toBeVisible();
  });

  test("shows the sentence it was opened about, with the passage still on screen", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/reading");
    await page.getByText("اقرأ نصاً").click();
    await page.getByRole("button", { name: /مبتدئ/ }).click();

    // The flipped passage renders one tappable ENGLISH word per span; the
    // Arabic scaffold sits behind each line's reveal.
    const line = page.getByRole("button", { name: "cafe", exact: true }).first();
    await expect(line).toBeVisible();

    // The per-line chip and the floating button read the same on screen; the
    // chip's longer accessible name is what separates them.
    await page.getByRole("button", { name: "اسأل الذكاء عن هذه الجملة" }).first().click();
    await expect(page.getByRole("dialog")).toBeVisible();

    // The card names the sentence, and the passage is still readable above it.
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("جملة")).toBeVisible();
    await expect(dialog.getByText("رحت المقهى الصبح.").first()).toBeVisible();
    await expect(line).toBeInViewport();

    await page.screenshot({ path: "/tmp/ask-ai-seeded.png" });
  });

  test("does not dim the page on desktop", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/reading");
    await expect(page.getByRole("heading", { name: /تمرين القراءة/ })).toBeVisible();
    await openPanel(page);

    // The old panel painted a bg-black/80 scrim over everything.
    const dialog = page.getByRole("dialog");
    const panel = (await dialog.boundingBox())!;
    expect(panel.width).toBeLessThan(1440 * 0.5);
    await expect(page.getByRole("heading", { name: /تمرين القراءة/ })).toBeInViewport();

    await page.screenshot({ path: "/tmp/ask-ai-desktop.png" });
  });
});

test.describe("what the tutor offers to do", () => {
  const ANSWER = {
    success: true,
    result: {
      phrase: "تعبان",
      inputMode: "translation",
      translations: [{ english: "I'm worn out", arabic: "تعبان", phonetic_ar: "", context: "", naturalness: 5, isPreferred: true }],
      vocabulary: [],
    },
  };

  const reply = (actions: unknown[]) => () => ({
    status: 200,
    body: null,
    stream: [{ ingleezy: { type: "actions", actions } }, { choices: [{ delta: { content: "جرّب هذه." } }] }],
  });

  const say = async (page: Page, text: string) => {
    await page.getByRole("textbox", { name: "سؤالك للمعلّم" }).fill(text);
    await page.getByRole("button", { name: "أرسل", exact: true }).click();
  };

  test.beforeEach(async ({ signInAs, backend, db }) => {
    await signInAs("free");
    db.seed("profiles", [aProfile()]);
    db.seed("user_xp", [aUserXp()]);
    db.seed("user_vocabulary", []);
    db.seed("user_phrases", []);
    db.seed("saved_chat_conversations", []);
    backend.stubFunction("how-do-i-say", ANSWER);
  });

  test("@phone saves a word only when its card is tapped", async ({ page, backend, db }) => {
    backend.stubFunction("assistant-chat", reply([{ type: "save_word", english: "exhausted", arabic: "منهك" }]));
    await page.goto("/ask");
    await openPanel(page);
    await say(page, "احفظ لي exhausted");

    const save = page.getByRole("button", { name: "احفظ: exhausted" });
    await expect(save).toBeVisible();
    expect(db.rows("user_vocabulary")).toHaveLength(0);
    await save.click();

    await expect(page.getByRole("button", { name: "محفوظة: exhausted" })).toBeDisabled();
    expect(db.rows("user_vocabulary")[0]).toMatchObject({ word_english: "exhausted", word_arabic: "منهك" });
    // Nothing in the panel runs off the side of a small phone.
    const dialog = page.getByRole("dialog");
    expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  });

  test("asks an Ask page a question even while that page is already open", async ({ page, backend }) => {
    backend.stubFunction(
      "assistant-chat",
      reply([{ type: "open_tool", to: "/how-do-i-say", query: "تعبان مرة" }]),
    );
    await page.goto("/how-do-i-say");
    await openPanel(page);
    await say(page, "كيف أقول تعبان مرة؟");
    await page.getByRole("button", { name: "افتح: كيف أقول؟" }).click();

    await expect(page.getByText("I'm worn out")).toBeVisible();
    expect(backend.callsTo("how-do-i-say").map((c) => c.body)).toEqual([{ phrase: "تعبان مرة", dialect: "Gulf" }]);
  });

  test("keeps the chat, and reopens it from the panel after a reload", async ({ page, backend, db }) => {
    backend.stubFunction("assistant-chat", () => streaming("To walk with ", "no plan."));
    await page.goto("/ask");
    await openPanel(page);
    await say(page, "ما معنى wander؟");
    await expect(page.getByRole("dialog")).toContainText("To walk with no plan.");
    await expect.poll(() => db.rows("saved_chat_conversations").length).toBe(1);

    await page.reload();
    await openPanel(page);
    await page.getByRole("button", { name: "المحادثات السابقة" }).click();
    await page.getByRole("region", { name: "المحادثات السابقة" }).getByText("ما معنى wander؟").click();

    await expect(page.getByRole("dialog")).toContainText("To walk with no plan.");
  });
});
