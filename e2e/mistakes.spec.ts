import { expect, test } from "./support/fixtures";
import { expectPhoneSafe } from "./support/phoneChecks";
import { TEST_USER_ID } from "../src/test/support/factories";
import type { MemoryDb } from "../src/test/support/postgrest/store";

/**
 * The learner's own mistakes.
 *
 * `learner_errors` collects every pronunciation miss, shadowing gap and
 * set-phrase mismatch, and has always fed the content generators. This page is
 * the first time the person who made them gets to see them.
 *
 * The rows are per-attempt and the page is per-*target*: five failed goes at
 * the same word are one entry saying you missed it five times, not five
 * entries. That grouping is the whole design — an ungrouped list would be
 * dominated by whatever was practised most recently — so the tests are mostly
 * about it, and about the dismissal that has to clear every row behind an
 * entry rather than just the one that named it.
 */

const errorId = (n: number) => `eeeeeeee-3333-4000-8000-00000000000${n}`;

const anError = (n: number, over: Record<string, unknown> = {}) => ({
  id: errorId(n),
  user_id: TEST_USER_ID,
  dialect: "Gulf",
  source: "pronunciation",
  error_kind: "mispronunciation",
  target_text: "مرحبا",
  produced_text: "مرهبا",
  detail: {},
  word_id: null,
  user_vocabulary_id: null,
  resolved_at: null,
  created_at: new Date(Date.now() - n * 3_600_000).toISOString(),
  ...over,
});

function seedMistakes(db: MemoryDb, rows: Array<Record<string, unknown>>) {
  db.seed("learner_errors", rows);
}

test.describe("reaching the page", () => {
  test("sends a signed-out visitor to sign in", async ({ page, signInAs }) => {
    await signInAs("anonymous");

    await page.goto("/mistakes");

    await expect(page).toHaveURL(/\/auth/);
  });

  test("lets a learner in", async ({ page, signInAs, db }) => {
    await signInAs("free");
    seedMistakes(db, []);

    await page.goto("/mistakes");

    await expect(page.getByRole("heading", { name: "أخطاؤك" })).toBeVisible();
  });
});

test.describe("the list", () => {
  test.beforeEach(async ({ signInAs }) => {
    await signInAs("free");
  });

  test("shows what the learner was aiming for", async ({ page, db }) => {
    seedMistakes(db, [anError(1)]);

    await page.goto("/mistakes");

    // The target, not the attempt. The point of the page is knowing what to go
    // and practise, and the wrong version is not the thing to memorise.
    await expect(page.getByText("مرحبا")).toBeVisible();
  });

  test("collapses repeated attempts at the same target into one entry", async ({ page, db }) => {
    seedMistakes(db, [
      anError(1, { target_text: "مرحبا" }),
      anError(2, { target_text: "مرحبا" }),
      anError(3, { target_text: "مرحبا" }),
    ]);

    await page.goto("/mistakes");

    // Ungrouped, whatever was practised most recently would fill the page and
    // bury everything else.
    await expect(page.getByText("مرحبا")).toHaveCount(1);
  });

  test("says how often a target was missed", async ({ page, db }) => {
    seedMistakes(db, [
      anError(1, { target_text: "مرحبا" }),
      anError(2, { target_text: "مرحبا" }),
      anError(3, { target_text: "مرحبا" }),
    ]);

    await page.goto("/mistakes");

    await expect(page.getByText(/3/).first()).toBeVisible();
  });

  test("keeps different targets apart", async ({ page, db }) => {
    seedMistakes(db, [
      anError(1, { target_text: "مرحبا" }),
      anError(2, { target_text: "شكرا" }),
    ]);

    await page.goto("/mistakes");

    await expect(page.getByText("مرحبا")).toBeVisible();
    await expect(page.getByText("شكرا")).toBeVisible();
  });

  test("shows only the active dialect's mistakes", async ({ page, db }) => {
    seedMistakes(db, [
      anError(1, { target_text: "مرحبا", dialect: "Gulf" }),
      anError(2, { target_text: "إزيك", dialect: "Egyptian" }),
    ]);

    await page.goto("/mistakes");

    // A pronunciation miss is dialect-specific by construction — the same word
    // is not said the same way, so an Egyptian miss is not a Gulf one.
    await expect(page.getByText("مرحبا")).toBeVisible();
    await expect(page.getByText("إزيك")).toHaveCount(0);
  });

  test("leaves out anything already dismissed", async ({ page, db }) => {
    seedMistakes(db, [
      anError(1, { target_text: "مرحبا" }),
      anError(2, { target_text: "شكرا", resolved_at: new Date().toISOString() }),
    ]);

    await page.goto("/mistakes");

    await expect(page.getByText("مرحبا")).toBeVisible();
    await expect(page.getByText("شكرا")).toHaveCount(0);
  });

  test("congratulates a learner with nothing outstanding", async ({ page, db }) => {
    seedMistakes(db, []);

    await page.goto("/mistakes");

    // An empty list here is good news, and the copy says where entries come
    // from so it does not read as a broken page.
    await expect(page.getByText("لا شيء عالق.")).toBeVisible();
    await expect(page.getByText(/النطق والمحاكاة/)).toBeVisible();
  });

  test("shows nothing belonging to another learner", async ({ page, db }) => {
    seedMistakes(db, [
      anError(1, { target_text: "مرحبا" }),
      anError(2, {
        target_text: "شكرا",
        user_id: "00000000-0000-4000-8000-0000000000ff",
      }),
    ]);

    await page.goto("/mistakes");

    await expect(page.getByText("مرحبا")).toBeVisible();
    await expect(page.getByText("شكرا")).toHaveCount(0);
  });
});

test.describe("hearing it said correctly", () => {
  test.beforeEach(async ({ signInAs, db }) => {
    await signInAs("free");
    seedMistakes(db, [anError(1)]);
  });

  test("synthesises nothing until asked", async ({ page, backend }) => {
    await page.goto("/mistakes");
    await expect(page.getByText("مرحبا")).toBeVisible();

    // One TTS request per entry on open would mean a page of twenty mistakes
    // costing twenty syntheses to look at.
    expect(backend.callsTo("munsit-tts")).toHaveLength(0);
    expect(backend.callsTo("azure-tts")).toHaveLength(0);
  });

  test("routes the target to the English Azure voice even when the learner's dialect is Gulf", async ({ page, backend }) => {
    await page.goto("/mistakes");
    await page.getByRole("button", { name: "اسمعها منطوقة صحيحاً" }).click();

    // `Mistakes.tsx` pins `voice: "en-US-JennyNeural"` because the target
    // being corrected is English, so `useAzureTTS` bypasses `munsit-tts` and
    // routes directly to `azure-tts` even for Gulf learners (W14).
    await expect.poll(() => backend.callsTo("azure-tts").length).toBeGreaterThan(0);
    expect(backend.lastCallTo("azure-tts")?.body).toMatchObject({
      text: "مرحبا",
      voice: "en-US-JennyNeural",
    });
    expect(backend.callsTo("munsit-tts")).toHaveLength(0);
  });
});

test.describe("dismissing a mistake", () => {
  test.beforeEach(async ({ signInAs }) => {
    await signInAs("free");
  });

  test("resolves every attempt behind the entry", async ({ page, db }) => {
    seedMistakes(db, [
      anError(1, { target_text: "مرحبا" }),
      anError(2, { target_text: "مرحبا" }),
      anError(3, { target_text: "مرحبا" }),
    ]);

    await page.goto("/mistakes");
    await page.getByRole("button", { name: "أتقنتها الآن" }).click();

    // The entry is a group, so dismissing it has to clear all three rows —
    // resolving only the one that named the group would leave the entry on the
    // page with a smaller count, which reads as the button not working.
    await expect
      .poll(() => db.rows("learner_errors").filter((r) => r.resolved_at === null).length)
      .toBe(0);
  });

  test("leaves other targets alone", async ({ page, db }) => {
    seedMistakes(db, [
      anError(1, { target_text: "مرحبا" }),
      anError(2, { target_text: "شكرا" }),
    ]);

    await page.goto("/mistakes");
    await page
      .getByRole("region", { name: "مرحبا" })
      .getByRole("button", { name: "أتقنتها الآن" })
      .click();

    await expect(page.getByText("مرحبا")).toHaveCount(0);
    await expect(page.getByText("شكرا")).toBeVisible();
  });

  test("empties the page when the last one is dismissed", async ({ page, db }) => {
    seedMistakes(db, [anError(1)]);

    await page.goto("/mistakes");
    await page.getByRole("button", { name: "أتقنتها الآن" }).click();

    // The list refetches rather than filtering in place, so the empty state is
    // the same one a learner with a clean slate sees.
    await expect(page.getByText("لا شيء عالق.")).toBeVisible();
  });

  test("keeps the entry when the update fails", async ({ page, db, expectConsoleErrors }) => {
    expectConsoleErrors([/.*/]);
    seedMistakes(db, [anError(1)]);
    db.failWrites("learner_errors", 500);

    await page.goto("/mistakes");
    await page.getByRole("button", { name: "أتقنتها الآن" }).click();

    // Nothing was resolved, so the entry has to stay — a learner told their
    // mistake was cleared when it was not will simply never see it again.
    await expect(page.getByText("مرحبا")).toBeVisible();
    expect(db.rows("learner_errors").filter((r) => r.resolved_at === null)).toHaveLength(1);
  });
});

test.describe("what went wrong", () => {
  test("groups the entries by kind and says why @phone", async ({ page, signInAs, db }) => {
    await signInAs("free");
    seedMistakes(db, [
      anError(1, { target_text: "three" }),
      anError(2, {
        source: "conversation",
        error_kind: "article",
        target_text: "I went to the market",
        produced_text: "I went to market",
        detail: { explanation: "نضع the قبل مكان نعرفه." },
      }),
    ]);

    await page.goto("/mistakes");

    const entry = page.getByRole("region", { name: "I went to the market" });
    await expect(entry.getByText("I went to market")).toBeVisible();
    await expect(entry.getByText("نضع the قبل مكان نعرفه.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "أدوات التعريف" })).toBeVisible();
    // Saying a word is not something a written drill can fix.
    await expect(page.getByRole("link", { name: "درّب نطقك" })).toHaveAttribute("href", "/pronunciation");
    await expectPhoneSafe(page);
  });

  test("offers no drill when everything on the list is about sound", async ({ page, signInAs, db }) => {
    await signInAs("free");
    seedMistakes(db, [anError(1, { target_text: "three" })]);
    await page.goto("/mistakes");
    await expect(page.getByText("three")).toBeVisible();
    await expect(page.getByRole("button", { name: "ابدأ التدريب" })).toHaveCount(0);
  });

  test("a list that could not be read is not a clean slate", async ({ page, signInAs, db, expectConsoleErrors }) => {
    expectConsoleErrors([/.*/]);
    await signInAs("free");
    db.failAlways("learner_errors", 500);
    await page.goto("/mistakes");
    await expect(page.getByText("تعذّر تحميل أخطائك")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("لا شيء عالق.")).toHaveCount(0);
  });
});

test.describe("the drill", () => {
  const market = "I went to the market";
  const card = {
    target: market,
    said: "I went to market",
    kind: "article",
    count: 2,
    why: "نضع the قبل مكان نعرفه.",
    meaning: "رحت السوق",
    situation: "تحكي عن يومك",
    choices: [
      { text: "I went to market", correct: false, yours: true },
      { text: market, correct: true },
    ],
    produce: "gap",
    gap: { before: "I went to", answer: "the", after: "market" },
  };
  const build = {
    ...card,
    target: "She has a car",
    said: null,
    meaning: "عندها سيارة",
    choices: [],
    produce: "build",
    gap: undefined,
    tiles: ["car", "a", "She", "has"],
  };

  test("asks about the learner's own sentences and records what they wrote @phone", async ({ page, signInAs, db, backend }) => {
    await signInAs("free");
    seedMistakes(db, [
      anError(1, { source: "writing", error_kind: "article", target_text: market, produced_text: "I went to market" }),
      anError(2, { source: "writing", error_kind: "article", target_text: "She has a car", produced_text: null }),
    ]);
    const recorded: unknown[] = [];
    backend.stubFunction("learner-tools", ({ body }) => {
      const request = body as { action: string; results?: unknown };
      if (request.action === "mistake_drill") return { cards: [card, build] };
      recorded.push(request.results);
      return { resolved: 1, missed: 1 };
    });

    await page.goto("/mistakes");
    await page.getByRole("button", { name: "ابدأ التدريب" }).click();

    // Tell right from wrong first; their own version is only named afterwards.
    await expect(page.getByText("هذا ما كتبته أو قلته")).toHaveCount(0);
    await page.getByRole("button", { name: "I went to market" }).click();
    await expect(page.getByText("ليست صحيحة")).toBeVisible();
    await expect(page.getByText("هذا ما كتبته أو قلته")).toBeVisible();
    await expect(page.getByText(card.why)).toBeVisible();
    await expectPhoneSafe(page);
    await page.getByRole("button", { name: "التالي" }).click();

    // Then write it.
    await page.getByLabel("الكلمة الناقصة").fill("The");
    await page.getByRole("button", { name: "تحقّق" }).click();
    await expect(page.getByText("صحيح", { exact: true })).toBeVisible();
    await expectPhoneSafe(page);
    await page.getByRole("button", { name: "التالي" }).click();

    for (const word of ["She", "has", "car", "a"]) {
      await page.getByRole("group", { name: "الكلمات" }).getByRole("button", { name: word, exact: true }).click();
    }
    await expectPhoneSafe(page);
    await page.getByRole("button", { name: "تحقّق" }).click();
    await expect(page.getByText("ليست صحيحة")).toBeVisible();
    await page.getByRole("button", { name: "التالي" }).click();

    await expect(page.getByRole("heading", { name: "انتهى التدريب" })).toBeVisible();
    await expect(page.getByText("1/2")).toBeVisible();
    await expect(page.getByText("ما كتبته صحيحاً خرج من قائمة أخطائك.")).toBeVisible();
    await expectPhoneSafe(page);
    // Whole sentences, once, with the first answer for each. Polled: the page
    // shows the score without waiting for the server to be told.
    await expect.poll(() => recorded).toEqual([
      [
        { target: market, answer: "I went to The market" },
        { target: "She has a car", answer: "She has car a" },
      ],
    ]);
    await page.getByRole("button", { name: "تم" }).click();
    await expect(page.getByRole("heading", { name: "أخطاؤك" })).toBeVisible();
  });

  test("keeps what was answered when the learner stops halfway", async ({ page, signInAs, db, backend }) => {
    await signInAs("free");
    seedMistakes(db, [anError(1, { source: "writing", error_kind: "article", target_text: market })]);
    const recorded: unknown[] = [];
    backend.stubFunction("learner-tools", ({ body }) => {
      const request = body as { action: string; results?: unknown };
      if (request.action === "mistake_drill") return { cards: [{ ...card, choices: [] }, build] };
      recorded.push(request.results);
      return { resolved: 1, missed: 0 };
    });

    await page.goto("/mistakes");
    await page.getByRole("button", { name: "ابدأ التدريب" }).click();
    await page.getByLabel("الكلمة الناقصة").fill("the");
    await page.getByRole("button", { name: "تحقّق" }).click();
    await page.getByRole("button", { name: "أنهِ التدريب" }).click();

    await expect.poll(() => recorded).toEqual([[{ target: market, answer: market }]]);
  });

  test("offers to save again when the result could not be saved", async ({ page, signInAs, db, backend, expectConsoleErrors }) => {
    expectConsoleErrors([/.*/]);
    await signInAs("free");
    seedMistakes(db, [anError(1, { source: "writing", error_kind: "article", target_text: market })]);
    let tries = 0;
    backend.stubFunction("learner-tools", ({ body }) => {
      if ((body as { action: string }).action === "mistake_drill") return { cards: [{ ...card, choices: [] }] };
      return ++tries === 1 ? { status: 500, body: { error: "tool_failed" } } : { resolved: 1, missed: 0 };
    });

    await page.goto("/mistakes");
    await page.getByRole("button", { name: "ابدأ التدريب" }).click();
    await page.getByLabel("الكلمة الناقصة").fill("the");
    await page.getByRole("button", { name: "تحقّق" }).click();
    await page.getByRole("button", { name: "التالي" }).click();
    await expect(page.getByText("لم نتمكّن من حفظ النتيجة.")).toBeVisible();
    await page.getByRole("button", { name: "حاول مرة أخرى" }).click();
    await expect(page.getByText("ما كتبته صحيحاً خرج من قائمة أخطائك.")).toBeVisible();
  });
});
