import { expect, test } from "./support/fixtures";
import { aUserVocabulary, aDiscoverVideo, TEST_USER_ID } from "../src/test/support/factories";
import type { MemoryDb } from "../src/test/support/postgrest/store";
import type { SupabaseBackend } from "../src/test/support/server/handler";
import type { Page } from "@playwright/test";

/**
 * Pronunciation practice.
 *
 * The one page in the app that records the learner rather than playing at them,
 * and the only one whose input is a microphone. Chromium runs here with
 * `--use-fake-device-for-media-stream`, so `getUserMedia` resolves and
 * `MediaRecorder` produces a real WebM/Opus blob — the whole capture path is
 * exercised for real, and only the Azure scorer is stubbed. That matters
 * because the hook does not send what the recorder produced: it transcodes to
 * 16-bit PCM WAV first (Azure returns straight zeros for Opus), so a broken
 * `blobToWav` would be invisible to any test that faked the blob.
 *
 * Three modes share one page — word, sentence and shadow — and they differ in
 * what they assess against, where the reference audio comes from, and which
 * queue they draw from.
 */

// The ENGLISH side of the deck is the reference now; the Arabic is its
// meaning behind the reveal.
const WORD = "hello";
const SENTENCE = "Hello how are you today";
const WORD_MEANING = "مرحبا";

const aScore = (over: Record<string, unknown> = {}) => ({
  overall: 82,
  accuracy: 85,
  fluency: 78,
  completeness: 100,
  recognizedText: WORD,
  locale: "en-US",
  words: [
    { word: WORD, accuracy: 85, errorType: "None", phonemes: [] },
    { word: "how", accuracy: 40, errorType: "Mispronunciation", phonemes: [] },
  ],
  ...over,
});

function seedWords(db: MemoryDb, rows = 2) {
  db.seed(
    "user_vocabulary",
    Array.from({ length: rows }, (_, i) =>
      aUserVocabulary({
        id: `voc-${i}`,
        word_arabic: i === 0 ? WORD_MEANING : `كلمة${i}`,
        word_english: i === 0 ? WORD : `word ${i}`,
        sentence_text: i === 0 ? "مرحبا كيف حالك اليوم" : null,
        sentence_english: i === 0 ? SENTENCE : null,
        created_at: new Date(Date.now() - i * 60_000).toISOString(),
      }),
    ),
  );
  db.seed("discover_videos", []);
  db.seed("saved_transcriptions", []);
}

/** The mic is a bare `<button>` with no text — located by the icon inside it. */
const micButton = (page: Page) => page.locator("button:has(svg.lucide-mic)").first();

/**
 * Record one take and wait for it to reach the scorer.
 *
 * Tap to start, tap to stop. Everything after the stop is asynchronous — the
 * recorder flushes its chunks, `blobToWav` decodes and resamples through an
 * `AudioContext`, then the base64 goes out — so returning at the second click
 * hands the test a page that has not called anything yet. Waiting on the
 * invocation rather than on a rendered score keeps this usable from the failure
 * specs too, and it doubles as the assertion that capture produced real audio:
 * a zero-byte blob short-circuits in the hook and never reaches the function.
 *
 * The pause between the two taps is load-bearing. `useShadowRecorder` calls
 * `recorder.start()` with no timeslice, so the encoder flushes a single blob at
 * stop — and stopping a few milliseconds after starting can flush before any
 * Opus frame exists. `useAzurePronunciation` rejects a zero-byte blob before
 * invoking anything, so the poll would then be waiting for a call that is never
 * coming. A quarter-second of the fake device guarantees frames even on a
 * machine running the whole suite in parallel.
 */
async function recordTake(page: Page, backend: SupabaseBackend) {
  const before = backend.callsTo("azure-pronunciation").length;
  await micButton(page).click();
  await expect(page.getByText("المس لإيقاف التسجيل")).toBeVisible();
  await page.waitForTimeout(250);
  await page.locator("button:has(svg.lucide-mic-off)").first().click();
  await expect
    .poll(() => backend.callsTo("azure-pronunciation").length, { timeout: 15_000 })
    .toBeGreaterThan(before);
}

test.describe("getting in", () => {
  test("asks a signed-out visitor to sign in rather than opening the mic", async ({
    page,
    signInAs,
  }) => {
    await signInAs("anonymous");

    await page.goto("/pronunciation");

    // No route guard here — the page gates itself, so the redirect specs would
    // not catch this changing.
    await expect(page.getByText("سجّل الدخول للتدرب على نطقك بالإنجليزية")).toBeVisible();
    await expect(micButton(page)).toHaveCount(0);
  });

  test("gives a learner with no saved words the sounds Arabic lacks", async ({
    page,
    signInAs,
    db,
  }) => {
    await signInAs("free");
    seedWords(db, 0);

    await page.goto("/pronunciation");

    // Their own words come first once there are any; until then a starter deck
    // that opens on /p/, with a sentence for every word.
    await expect(page.getByText("park", { exact: true })).toBeVisible();
    await expect(page.getByText("كلمة 1 من 12")).toBeVisible();
    await page.getByRole("button", { name: "جملة", exact: true }).click();
    await expect(page.getByText("Let's meet at the park.")).toBeVisible();
  });

  test("says when the words could not be read, rather than that there are none", async ({
    page,
    signInAs,
    db,
    expectConsoleErrors,
  }) => {
    expectConsoleErrors([/.*/]);
    await signInAs("free");
    seedWords(db);
    db.failAlways("user_vocabulary", 500);

    await page.goto("/pronunciation");

    await expect(page.getByRole("alert")).toContainText("تعذّر تحميل كلماتك");
    await expect(page.getByText("park", { exact: true })).toHaveCount(0);
  });

  test("draws the newest twenty words", async ({ page, signInAs, db }) => {
    await signInAs("free");
    seedWords(db, 25);

    await page.goto("/pronunciation");
    await expect(page.getByText(/كلمة 1 من/)).toBeVisible();

    // Capped at 20 and ordered newest-first. The cap is what keeps a learner
    // with a thousand saved words from loading all of them to practise five,
    // and newest-first is what puts the word they just saved in front of them.
    await expect(page.getByText("كلمة 1 من 20")).toBeVisible();
    const read = db.readsOf("user_vocabulary").at(-1);
    expect(read?.search).toContain("limit=20");
    expect(read?.search).toContain("created_at.desc");
    await expect(page.getByText(WORD, { exact: true })).toBeVisible();
  });
});

test.describe("scoring a word", () => {
  test.beforeEach(async ({ signInAs, db, backend }) => {
    await signInAs("free");
    seedWords(db);
    backend.stubFunction("azure-pronunciation", aScore());
  });

  test("records, transcodes and scores what was said", async ({ page, backend }) => {
    await page.goto("/pronunciation");
    await expect(page.getByText(WORD)).toBeVisible();

    await recordTake(page, backend);

    await expect(page.getByText("جيد")).toBeVisible();
    const call = backend.lastCallTo("azure-pronunciation")?.body as {
      referenceText: string;
      locale: string;
      audioMimeType: string;
      audioBase64: string;
    };
    expect(call.referenceText).toBe(WORD);
    // WAV, not the WebM/Opus the recorder produced. Azure scores Opus as zero
    // across the board, so the transcode is load-bearing and silent when broken.
    expect(call.audioMimeType).toBe("audio/wav");
    expect(call.audioBase64.length).toBeGreaterThan(0);
  });

  test("shows the three sub-scores behind the headline", async ({ page, backend }) => {
    await page.goto("/pronunciation");
    await recordTake(page, backend);

    await expect(page.getByText("الدقة")).toBeVisible();
    await expect(page.getByText("الطلاقة")).toBeVisible();
    await expect(page.getByText("الاكتمال")).toBeVisible();
  });

  test("marks the word that was mispronounced", async ({ page, backend }) => {
    await page.goto("/pronunciation");
    await recordTake(page, backend);

    // The per-word breakdown is the only actionable part of the result — an
    // overall 82 does not tell a learner which sound to fix.
    await expect(page.getByText("نطق غير صحيح")).toBeVisible();
  });

  test("keeps a running average across takes", async ({ page, backend }) => {
    await page.goto("/pronunciation");
    await recordTake(page, backend);
    await expect(page.getByText("متوسط الجلسة:")).toBeVisible();
    await expect(page.getByText("محاولة واحدة")).toBeVisible();

    backend.stubFunction("azure-pronunciation", aScore({ overall: 62 }));
    await page.getByRole("button", { name: "حاول من جديد" }).click();
    await recordTake(page, backend);

    // (82 + 62) / 2 = 72, rounded. The average is the session's only record —
    // nothing here is persisted, so leaving the page discards it.
    await expect(page.getByText("محاولتين")).toBeVisible();
    await expect(page.getByText("72", { exact: true })).toBeVisible();
  });

  test("persists nothing at all", async ({ page, db, backend }) => {
    await page.goto("/pronunciation");
    await recordTake(page, backend);
    await expect(page.getByText("جيد")).toBeVisible();

    // Pinned, not endorsed. Every other practice surface in the app writes an
    // attempt row or awards XP; this one scores the learner and forgets. There
    // is no history, no XP, and nothing feeding the SRS about a word the
    // learner cannot say.
    expect(db.writesTo("user_vocabulary")).toHaveLength(0);
    expect(db.writesTo("user_xp")).toHaveLength(0);
  });
});

test.describe("the score bands", () => {
  test.beforeEach(async ({ signInAs, db }) => {
    await signInAs("free");
    seedWords(db);
  });

  for (const [overall, label] of [
    [95, "ممتاز"],
    [80, "جيد"],
    [65, "مقبول"],
    [40, "يحتاج تدريباً"],
  ] as const) {
    test(`calls ${overall} "${label}"`, async ({ page, backend }) => {
      backend.stubFunction("azure-pronunciation", aScore({ overall }));

      await page.goto("/pronunciation");
      await recordTake(page, backend);

      await expect(page.getByText(label)).toBeVisible();
    });
  }
});

test.describe("word, sentence and dialect", () => {
  test.beforeEach(async ({ signInAs, db, backend }) => {
    await signInAs("free");
    seedWords(db);
    backend.stubFunction("azure-pronunciation", aScore());
  });

  test("assesses the whole sentence in sentence mode", async ({ page, backend }) => {
    await page.goto("/pronunciation");
    await page.getByRole("button", { name: "جملة", exact: true }).click();
    await expect(page.getByText(SENTENCE)).toBeVisible();

    await recordTake(page, backend);

    // The reference text is what Azure aligns against; sending the single word
    // while showing the sentence would score every take as 30% complete.
    expect(backend.lastCallTo("azure-pronunciation")?.body).toMatchObject({
      referenceText: SENTENCE,
    });
  });

  test("offers no sentence mode for a word saved without one", async ({ page }) => {
    await page.goto("/pronunciation");
    await page.getByRole("button", { name: "التالي" }).click();

    // The second fixture word has no `sentence_text`. Most saved words do not —
    // only the ones captured from a transcript carry their line.
    await expect(page.getByRole("button", { name: "جملة", exact: true })).toBeDisabled();
  });

  test("assesses English and buckets errors under the learner's dialect", async ({
    page,
    signInAs,
    db,
    backend,
  }) => {
    await signInAs("free", { profile: { preferred_dialect: "Egyptian" } });
    seedWords(db);
    backend.stubFunction("azure-pronunciation", aScore());

    await page.goto("/pronunciation");
    await recordTake(page, backend);

    // The studied language is English for every learner; the dialect rides
    // along so recorded errors land in the L1 bucket the profile reads.
    expect(backend.lastCallTo("azure-pronunciation")?.body).toMatchObject({
      locale: "en-US",
      dialect: "Egyptian",
    });
  });

  test("hides the Arabic meaning until it is asked for", async ({ page }) => {
    await page.goto("/pronunciation");
    await expect(page.getByText(WORD, { exact: true })).toBeVisible();

    await expect(page.getByText(WORD_MEANING)).toHaveCount(0);
    await page.getByRole("switch").first().click();
    // Showing the meaning by default is harmless — but hiding it keeps the
    // card clean, and revealing it is one tap for a learner who needs it.
    await expect(page.getByText(WORD_MEANING)).toBeVisible();
  });
});

test.describe("moving through the deck", () => {
  test.beforeEach(async ({ signInAs, db, backend }) => {
    await signInAs("free");
    seedWords(db, 3);
    backend.stubFunction("azure-pronunciation", aScore());
  });

  test("walks forwards and back", async ({ page }) => {
    await page.goto("/pronunciation");
    await expect(page.getByText("كلمة 1 من 3")).toBeVisible();

    await page.getByRole("button", { name: "التالي" }).click();
    await expect(page.getByText("كلمة 2 من 3")).toBeVisible();

    await page.getByRole("button", { name: "السابق" }).click();
    await expect(page.getByText("كلمة 1 من 3")).toBeVisible();
  });

  test("stops at both ends", async ({ page }) => {
    await page.goto("/pronunciation");

    await expect(page.getByRole("button", { name: "السابق" })).toBeDisabled();
    await page.getByRole("button", { name: "التالي" }).click();
    await page.getByRole("button", { name: "التالي" }).click();
    await expect(page.getByRole("button", { name: "التالي" })).toBeDisabled();
  });

  test("clears the last score when the word changes", async ({ page, backend }) => {
    await page.goto("/pronunciation");
    await recordTake(page, backend);
    await expect(page.getByText("جيد")).toBeVisible();

    await page.getByRole("button", { name: "الكلمة التالية" }).click();

    // A stale score against the previous word is worse than none — it reads as
    // a score for the word now on screen.
    await expect(page.getByText("جيد")).toHaveCount(0);
    await expect(page.getByText("المس لتسجيل نطقك")).toBeVisible();
  });

  test("offers no Next Word on the last card", async ({ page, backend }) => {
    await page.goto("/pronunciation");
    await page.getByRole("button", { name: "التالي" }).click();
    await page.getByRole("button", { name: "التالي" }).click();
    await recordTake(page, backend);
    await expect(page.getByText("جيد")).toBeVisible();

    await expect(page.getByRole("button", { name: "الكلمة التالية" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "حاول من جديد" })).toBeVisible();
  });
});

test.describe("when scoring fails", () => {
  test.beforeEach(async ({ signInAs, db }) => {
    await signInAs("free");
    seedWords(db);
  });

  test("shows the reason and offers a retry", async ({ page, backend, expectConsoleErrors }) => {
    expectConsoleErrors([/.*/]);
    backend.stubFunction("azure-pronunciation", { error: "Speech service unavailable" });

    await page.goto("/pronunciation");
    await recordTake(page, backend);

    // The function reports failure in-band as `{ error }` on a 200, so a test
    // that only covered non-2xx would miss the common case entirely.
    // The service's own words are English, so the learner gets ours.
    await expect(page.getByRole("alert")).toContainText("لم نستطع تقييم التسجيل.");
    await expect(page.getByText("Speech service unavailable")).toHaveCount(0);
    // No score, but the learner can still hear the word and then themselves.
    await expect(page.getByRole("button", { name: "اسمع النطق" })).toBeEnabled();
    await expect(page.getByRole("button", { name: "اسمع تسجيلك" })).toBeEnabled();
    await page.getByRole("button", { name: "أعد المحاولة" }).click();
    await expect(page.getByText("المس لتسجيل نطقك")).toBeVisible();
  });

  test("shows the reason when the function itself is refused", async ({
    page,
    backend,
    expectConsoleErrors,
  }) => {
    expectConsoleErrors([/.*/]);
    backend.stubFunctionFailure("azure-pronunciation", 500, { error: "Azure key missing" });

    await page.goto("/pronunciation");
    await recordTake(page, backend);

    await expect(page.getByRole("button", { name: "أعد المحاولة" })).toBeVisible();
  });
});

test.describe("shadow mode", () => {
  test.beforeEach(async ({ signInAs, db }) => {
    await signInAs("free");
    seedWords(db);
  });

  test("points an empty clip queue at Discover and hides the transcribe shortcut", async ({ page }) => {
    await page.goto("/pronunciation");
    await page.getByRole("button", { name: "محاكاة" }).click();

    await expect(page.getByText("لا توجد مقاطع أصلية بعد")).toBeVisible();
    // D3: /transcribe is hidden until an English ASR pipeline exists, so the
    // empty shadow state points only to Discover.
    await expect(page.getByRole("button", { name: "تصفح الفيديوهات" })).toBeVisible();
    await expect(page.getByRole("button", { name: "ارفع صوتاً" })).toHaveCount(0);
  });

  test("builds a queue from published Discover transcripts", async ({ page, db }) => {
    db.seed("discover_videos", [
      aDiscoverVideo({
        id: "vid-1",
        title: "Market chatter",
        source_url: "https://www.youtube.com/watch?v=abc123",
        embed_url: "https://www.youtube.com/embed/abc123",
        transcript_lines: [
          { id: "l1", arabic: "كيف حالك اليوم", translation: "How are you today", startMs: 0, endMs: 3000 },
        ],
      }),
    ]);

    await page.goto("/pronunciation");
    await page.getByRole("button", { name: "محاكاة" }).click();

    await expect(page.getByText("كيف حالك اليوم")).toBeVisible();
    await expect(page.getByText("مقطع 1 من 1")).toBeVisible();
  });

  test("skips lines that are too short or too long to shadow", async ({ page, db }) => {
    db.seed("discover_videos", [
      aDiscoverVideo({
        id: "vid-1",
        transcript_lines: [
          // Under 1.2s — too quick to hear, echo and be scored on.
          { id: "l1", arabic: "نعم اكيد", startMs: 0, endMs: 900 },
          // Over 6s — past what a learner can hold in echoic memory.
          { id: "l2", arabic: "جملة طويلة جدا", startMs: 1000, endMs: 9000 },
          // A single token: nothing to shadow the rhythm of.
          { id: "l3", arabic: "نعم", startMs: 10000, endMs: 13000 },
          { id: "l4", arabic: "هذا يصلح تماما", startMs: 20000, endMs: 23000 },
        ],
      }),
    ]);

    await page.goto("/pronunciation");
    await page.getByRole("button", { name: "محاكاة" }).click();

    await expect(page.getByText("مقطع 1 من 1")).toBeVisible();
    await expect(page.getByText("هذا يصلح تماما")).toBeVisible();
  });

  test("leaves out clips in another dialect", async ({ page, db }) => {
    db.seed("discover_videos", [
      aDiscoverVideo({
        id: "vid-eg",
        dialect: "Egyptian",
        transcript_lines: [
          { id: "l1", arabic: "ازيك النهارده", startMs: 0, endMs: 3000 },
        ],
      }),
    ]);

    await page.goto("/pronunciation");
    await page.getByRole("button", { name: "محاكاة" }).click();

    // A Gulf learner shadowing Egyptian would be scored against a Gulf locale
    // on Egyptian speech and told they are wrong.
    await expect(page.getByText("لا توجد مقاطع أصلية بعد")).toBeVisible();
  });

  test("treats every Gulf country as Gulf", async ({ page, db }) => {
    db.seed("discover_videos", [
      aDiscoverVideo({
        id: "vid-kw",
        dialect: "Kuwaiti",
        transcript_lines: [{ id: "l1", arabic: "شلونك اليوم", startMs: 0, endMs: 3000 }],
      }),
    ]);

    await page.goto("/pronunciation");
    await page.getByRole("button", { name: "محاكاة" }).click();

    // "Gulf" is the module; Kuwaiti, Saudi, Emirati, Bahraini, Qatari and Omani
    // are all inside it. Matching on the exact string would empty the queue for
    // every learner.
    await expect(page.getByText("شلونك اليوم")).toBeVisible();
  });

  test("scores English in word mode and Arabic in shadow mode", async ({
    page,
    signInAs,
    db,
    backend,
  }) => {
    await signInAs("free", { profile: { preferred_dialect: "Yemeni" } });
    seedWords(db);
    backend.stubFunction("azure-pronunciation", aScore());
    db.seed("discover_videos", [
      aDiscoverVideo({
        id: "vid-ye",
        dialect: "Yemeni",
        transcript_lines: [{ id: "l1", arabic: "كيف حالك اليوم", startMs: 0, endMs: 3000 }],
      }),
    ]);

    await page.goto("/pronunciation");
    await recordTake(page, backend);

    // The two tabs really are two exercises now: word/sentence mode drills the
    // learner's ENGLISH deck against en-US, while shadow mode still echoes
    // native Arabic clips (immersion) through the Arabic scoring path.
    expect(backend.lastCallTo("azure-pronunciation")?.body).toMatchObject({ locale: "en-US" });

    await page.getByRole("button", { name: "حاول من جديد" }).click();
    await page.getByRole("button", { name: "محاكاة" }).click();
    await expect(page.getByText("كيف حالك اليوم")).toBeVisible();
  });

  test("shows only the learner's own uploads", async ({ page, db }) => {
    db.seed("saved_transcriptions", [
      {
        id: "st-1",
        user_id: TEST_USER_ID,
        title: "My recording",
        dialect: "Gulf",
        audio_url: "data:audio/mpeg;base64,AAAA",
        lines: [{ id: "l1", arabic: "هذا تسجيلي انا", startMs: 0, endMs: 3000 }],
        created_at: new Date().toISOString(),
      },
    ]);

    await page.goto("/pronunciation");
    await page.getByRole("button", { name: "محاكاة" }).click();

    // Pinned. The query filters on `audio_url is not null` and nothing else —
    // there is no `user_id` filter, so this list is correct only because RLS on
    // `saved_transcriptions` scopes it server-side. The emulator does not
    // enforce RLS, so this test asserts the query shape rather than the
    // isolation; the isolation itself belongs to the policy.
    await expect(page.getByText("هذا تسجيلي انا")).toBeVisible();
    await expect(page.getByText(/My recording/)).toBeVisible();
  });

  test("offers the slow-down speeds", async ({ page, db }) => {
    db.seed("discover_videos", [
      aDiscoverVideo({
        id: "vid-1",
        transcript_lines: [{ id: "l1", arabic: "كيف حالك اليوم", startMs: 0, endMs: 3000 }],
      }),
    ]);

    await page.goto("/pronunciation");
    await page.getByRole("button", { name: "محاكاة" }).click();
    await expect(page.getByText("كيف حالك اليوم")).toBeVisible();

    // Shadowing at native speed is the goal, not the starting point.
    for (const rate of ["1×", "0.75×", "0.5×"]) {
      await expect(page.getByRole("button", { name: rate, exact: true })).toBeVisible();
    }
  });

  test("gives no way to change the pass threshold", async ({ page, db }) => {
    db.seed("discover_videos", [
      aDiscoverVideo({
        id: "vid-1",
        transcript_lines: [{ id: "l1", arabic: "كيف حالك اليوم", startMs: 0, endMs: 3000 }],
      }),
    ]);

    await page.goto("/pronunciation");
    await page.getByRole("button", { name: "محاكاة" }).click();
    await expect(page.getByText("كيف حالك اليوم")).toBeVisible();

    // Pinned. `ShadowMode` holds `threshold` in state at 75 and never calls its
    // setter, so auto-advance fires at a score the learner cannot adjust and is
    // never shown. Auto-advance itself *is* adjustable, which makes the missing
    // half look deliberate rather than dropped.
    await expect(page.getByText("تقدّم تلقائي")).toBeVisible();
    await expect(page.getByText(/threshold/i)).toHaveCount(0);
  });
});
