import { act, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAuth } from "./useAuth";
import { renderHookWithProviders, TEST_USER_ID } from "@/test/support/react/harness";
import { aUserVocabulary, videoId } from "@/test/support/factories";
import type { QuizItem } from "@/lib/videoDebrief";
import {
  SessionPlanError,
  sessionPlanError,
  useDebriefPlan,
  useDebriefWordReview,
  useRecordWordLookup,
} from "./useVideoDebrief";

/**
 * The debrief's data: the plan the session runs on, the look-ups that feed
 * its quiz, and the reviews a quiz answer writes back to My Words.
 */

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  vi.restoreAllMocks();
});

const VIDEO = videoId(0);

describe("sessionPlanError", () => {
  it("keeps the function's own message, key and status", async () => {
    const context = new Response(JSON.stringify({ error: "no_transcript", message: "لا نص لهذا المقطع." }), { status: 422 });
    const error = await sessionPlanError({ context }, "fallback");
    expect(error).toBeInstanceOf(SessionPlanError);
    expect(error).toMatchObject({ message: "لا نص لهذا المقطع.", status: 422, code: "no_transcript" });
  });

  it("falls back when the body is not JSON or there is no response at all", async () => {
    const notJson = await sessionPlanError({ context: new Response("oops", { status: 500 }) }, "fallback");
    expect(notJson).toMatchObject({ message: "fallback", status: 500, code: null });

    const nothing = await sessionPlanError(null, "fallback");
    expect(nothing).toMatchObject({ message: "fallback", status: null, code: null });
  });

  it("ignores fields of the wrong type", async () => {
    const context = new Response(JSON.stringify({ error: 7, message: false }), { status: 400 });
    expect(await sessionPlanError({ context }, "fallback")).toMatchObject({ message: "fallback", code: null });
  });
});

describe("useDebriefPlan", () => {
  it("asks the function for this video's plan", async () => {
    const plan = { steps: ["gist", "recap"], quiz: [], shadow: [] };
    const rendered = renderHookWithProviders(() => useDebriefPlan(VIDEO), {
      persona: "standard",
      seed: (backend) => backend.stubFunction("video-debrief", plan),
    });
    cleanup = rendered.cleanup;

    await waitFor(() => expect(rendered.result.current.data).toEqual(plan));
    expect(rendered.backend.lastCallTo("video-debrief")?.body).toMatchObject({ action: "plan", videoId: VIDEO });
    // The learner's own dialect, for the tutor's Arabic and their level.
    expect(typeof (rendered.backend.lastCallTo("video-debrief")?.body as { dialect?: unknown }).dialect).toBe("string");
  });

  it("surfaces the server's refusal as a SessionPlanError", async () => {
    const rendered = renderHookWithProviders(() => useDebriefPlan(VIDEO), {
      persona: "standard",
      seed: (backend) =>
        backend.stubFunctionFailure("video-debrief", 403, { error: "subscription_required", message: "مدفوعة" }),
    });
    cleanup = rendered.cleanup;

    await waitFor(() => expect(rendered.result.current.error).toBeInstanceOf(SessionPlanError));
    expect(rendered.result.current.error).toMatchObject({ status: 403, code: "subscription_required" });
  });

  it("asks nothing without a video", () => {
    const rendered = renderHookWithProviders(() => useDebriefPlan(undefined), { persona: "standard" });
    cleanup = rendered.cleanup;
    expect(rendered.result.current.fetchStatus).toBe("idle");
    expect(rendered.backend.callsTo("video-debrief")).toHaveLength(0);
  });
});

describe("useRecordWordLookup", () => {
  it("records a tapped word once per video, lower-cased", async () => {
    const rendered = renderHookWithProviders(() => ({ record: useRecordWordLookup(VIDEO), auth: useAuth() }), {
      persona: "standard",
    });
    cleanup = rendered.cleanup;
    await waitFor(() => expect(rendered.result.current.auth.user).toBeTruthy());

    act(() => rendered.result.current.record({ english: "  Tired ", arabic: " تعبان ", lineId: "line-1" }));

    await waitFor(() => expect(rendered.backend.db.rows("video_word_lookups")).toHaveLength(1));
    expect(rendered.backend.db.rows("video_word_lookups")[0]).toMatchObject({
      user_id: TEST_USER_ID,
      video_id: VIDEO,
      word_english: "tired",
      word_arabic: "تعبان",
      line_id: "line-1",
    });
  });

  it("records nothing for an empty word, without a video or for a visitor", async () => {
    const noVideo = renderHookWithProviders(() => useRecordWordLookup(undefined), { persona: "standard" });
    act(() => noVideo.result.current({ english: "tired" }));
    act(() => noVideo.result.current.call(null, { english: "   " }));
    act(() => noVideo.result.current({ english: "x".repeat(61) }));
    expect(noVideo.backend.db.rows("video_word_lookups")).toHaveLength(0);
    noVideo.cleanup();

    const visitor = renderHookWithProviders(() => useRecordWordLookup(VIDEO), { persona: "anonymous" });
    cleanup = visitor.cleanup;
    act(() => visitor.result.current({ english: "tired" }));
    expect(visitor.backend.db.rows("video_word_lookups")).toHaveLength(0);
  });

  it("keeps a long tap out and trims a long meaning to the table's bounds", async () => {
    const rendered = renderHookWithProviders(() => ({ record: useRecordWordLookup(VIDEO), auth: useAuth() }), {
      persona: "standard",
    });
    cleanup = rendered.cleanup;
    await waitFor(() => expect(rendered.result.current.auth.user).toBeTruthy());

    act(() => rendered.result.current.record({ english: "a ".repeat(40) }));
    act(() => rendered.result.current.record({ english: "tired", arabic: "ت".repeat(200), lineId: "l".repeat(80) }));

    await waitFor(() => expect(rendered.backend.db.rows("video_word_lookups")).toHaveLength(1));
    const row = rendered.backend.db.rows("video_word_lookups")[0];
    expect(String(row.word_arabic)).toHaveLength(120);
    expect(String(row.line_id)).toHaveLength(64);
  });

  it("only warns when the write fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const rendered = renderHookWithProviders(() => ({ record: useRecordWordLookup(VIDEO), auth: useAuth() }), {
      persona: "standard",
      seed: (backend) => backend.db.failAlways("video_word_lookups", 500),
    });
    cleanup = rendered.cleanup;
    await waitFor(() => expect(rendered.result.current.auth.user).toBeTruthy());

    act(() => rendered.result.current.record({ english: "tired" }));
    await waitFor(() => expect(warn).toHaveBeenCalled());
  });
});

describe("useDebriefWordReview", () => {
  const item = (over: Partial<QuizItem> = {}): QuizItem => ({
    id: "q1",
    english: "tired",
    arabic: "تعبان",
    source: "saved",
    options: ["تعبان", "جوعان"],
    answerIndex: 0,
    vocabularyId: "vocab-1",
    ...over,
  });

  it("reschedules the saved word's flashcard on the recognition side", async () => {
    const rendered = renderHookWithProviders(() => useDebriefWordReview(), {
      persona: "standard",
      seed: (backend) =>
        backend.db.seed("user_vocabulary", [aUserVocabulary({ id: "vocab-1", user_id: TEST_USER_ID, next_review_at: null })]),
    });
    cleanup = rendered.cleanup;

    let moved = false;
    await act(async () => {
      moved = await rendered.result.current(item(), false);
    });

    expect(moved).toBe(true);
    const row = rendered.backend.db.rows("user_vocabulary")[0];
    expect(row.last_result).toBe("again");
    expect(row.next_review_at).not.toBeNull();
  });

  it("moves nothing for a word that is not in My Words", async () => {
    const rendered = renderHookWithProviders(() => useDebriefWordReview(), { persona: "standard" });
    cleanup = rendered.cleanup;

    let unsaved = true;
    let missing = true;
    await act(async () => {
      unsaved = await rendered.result.current(item({ vocabularyId: undefined }), true);
      missing = await rendered.result.current(item({ vocabularyId: "gone" }), true);
    });
    expect(unsaved).toBe(false);
    expect(missing).toBe(false);
  });
});
