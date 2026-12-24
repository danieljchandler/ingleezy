import { describe, expect, it, afterEach } from "vitest";
import { act, waitFor } from "@testing-library/react";
import { renderHookWithProviders } from "@/test/support/react/harness";
import { aDiscoverVideo, aUserVocabulary, daysAgo, many, videoId, vocabId, TEST_USER_ID } from "@/test/support/factories";
import { useAuth } from "./useAuth";
import {
  DUPLICATE_WORD_MESSAGE,
  useAddUserVocabulary,
  useDeleteUserVocabulary,
  useRestoreUserVocabulary,
  useUpdateUserVocabulary,
  useUserVocabulary,
  type WordEdit,
} from "./useUserVocabulary";

/**
 * The saved-vocabulary query.
 *
 * Runs the real supabase-js client against the in-memory backend, so the URL
 * this hook builds is what is being tested. That is the point: a filter on the
 * wrong column, or a select naming one that no longer exists, produces an empty
 * list rather than an error — and a mocked query builder would return the
 * fixture either way and never notice.
 */

let cleanup: (() => void) | undefined;
afterEach(() => cleanup?.());

const OTHER_USER = "00000000-0000-4000-8000-000000000009";

describe("useUserVocabulary", () => {
  it("returns the signed-in learner's words", async () => {
    const rendered = renderHookWithProviders(() => useUserVocabulary(), {
      persona: "free",
      seed: (backend) =>
        backend.db.seed("user_vocabulary", [
          aUserVocabulary({ id: vocabId(0), word_arabic: "قلم", word_english: "pen" }),
          aUserVocabulary({ id: vocabId(1), word_arabic: "كتاب", word_english: "book" }),
        ]),
    });
    cleanup = rendered.cleanup;

    await waitFor(() => expect(rendered.result.current.isSuccess).toBe(true));
    expect(rendered.result.current.data).toHaveLength(2);
  });

  it("does not return another learner's words", async () => {
    // The filter is the only thing standing between two accounts' vocabularies.
    const rendered = renderHookWithProviders(() => useUserVocabulary(), {
      persona: "free",
      seed: (backend) =>
        backend.db.seed("user_vocabulary", [
          aUserVocabulary({ id: vocabId(0), user_id: TEST_USER_ID, word_arabic: "مِلكي" }),
          aUserVocabulary({ id: vocabId(1), user_id: OTHER_USER, word_arabic: "لغيري" }),
        ]),
    });
    cleanup = rendered.cleanup;

    await waitFor(() => expect(rendered.result.current.isSuccess).toBe(true));
    expect(rendered.result.current.data?.map((word) => word.word_arabic)).toEqual(["مِلكي"]);
  });

  it("returns only the active dialect by default", async () => {
    const rendered = renderHookWithProviders(() => useUserVocabulary(), {
      persona: "free",
      seed: (backend) =>
        backend.db.seed("user_vocabulary", [
          aUserVocabulary({ id: vocabId(0), dialect: "Gulf", word_arabic: "خليجي" }),
          aUserVocabulary({ id: vocabId(1), dialect: "Egyptian", word_arabic: "مصري" }),
        ]),
    });
    cleanup = rendered.cleanup;

    await waitFor(() => expect(rendered.result.current.isSuccess).toBe(true));
    expect(rendered.result.current.data?.map((word) => word.word_arabic)).toEqual(["خليجي"]);
  });

  it("returns every dialect when asked to mix", async () => {
    const rendered = renderHookWithProviders(() => useUserVocabulary(true), {
      persona: "free",
      seed: (backend) =>
        backend.db.seed("user_vocabulary", [
          aUserVocabulary({ id: vocabId(0), dialect: "Gulf" }),
          aUserVocabulary({ id: vocabId(1), dialect: "Egyptian" }),
        ]),
    });
    cleanup = rendered.cleanup;

    await waitFor(() => expect(rendered.result.current.isSuccess).toBe(true));
    expect(rendered.result.current.data).toHaveLength(2);
  });

  it("returns the newest first", async () => {
    const rendered = renderHookWithProviders(() => useUserVocabulary(), {
      persona: "free",
      seed: (backend) =>
        backend.db.seed("user_vocabulary", [
          aUserVocabulary({ id: vocabId(0), word_arabic: "أقدم", created_at: daysAgo(30) }),
          aUserVocabulary({ id: vocabId(1), word_arabic: "أحدث", created_at: daysAgo(1) }),
        ]),
    });
    cleanup = rendered.cleanup;

    await waitFor(() => expect(rendered.result.current.isSuccess).toBe(true));
    expect(rendered.result.current.data?.[0].word_arabic).toBe("أحدث");
  });

  it("does not query at all for a signed-out visitor", async () => {
    // `enabled: !!user` keeps the query idle rather than firing one that would
    // be rejected by RLS anyway. It stays pending, which is why this asserts on
    // fetchStatus rather than waiting for a result that never comes.
    const rendered = renderHookWithProviders(() => useUserVocabulary(), {
      persona: "anonymous",
      seed: (backend) => backend.db.seed("user_vocabulary", [aUserVocabulary()]),
    });
    cleanup = rendered.cleanup;

    await waitFor(() => expect(rendered.result.current.fetchStatus).toBe("idle"));
    expect(rendered.result.current.data).toBeUndefined();
    expect(rendered.backend.db.readsOf("user_vocabulary")).toHaveLength(0);
  });

  it("reports an error rather than an empty deck when the query fails", async () => {
    // An empty array here tells the learner they have saved nothing, which is
    // indistinguishable from a real empty state.
    const rendered = renderHookWithProviders(() => useUserVocabulary(), {
      persona: "free",
      seed: (backend) => backend.db.failAlways("user_vocabulary", 500),
    });
    cleanup = rendered.cleanup;

    await waitFor(() => expect(rendered.result.current.isError).toBe(true));
    expect(rendered.result.current.data).toBeUndefined();
  });

  it("returns an empty list when the learner has saved nothing", async () => {
    const rendered = renderHookWithProviders(() => useUserVocabulary(), {
      persona: "free",
      seed: (backend) => backend.db.seed("user_vocabulary", []),
    });
    cleanup = rendered.cleanup;

    await waitFor(() => expect(rendered.result.current.isSuccess).toBe(true));
    expect(rendered.result.current.data).toEqual([]);
  });
});

describe("a list longer than one page", () => {
  it("reads past the thousand rows an unbounded select stops at", async () => {
    // An import writes hundreds of rows with one created_at, so every row here
    // ties and only the id keeps the pages from overlapping.
    const created_at = daysAgo(1);
    const rendered = renderHookWithProviders(() => useUserVocabulary(), {
      persona: "free",
      seed: (backend) =>
        backend.db.seed(
          "user_vocabulary",
          many(aUserVocabulary, 1005, (index) => ({ id: vocabId(index), word_english: `word ${index}`, created_at })),
        ),
    });
    cleanup = rendered.cleanup;

    await waitFor(() => expect(rendered.result.current.isSuccess).toBe(true));
    expect(new Set(rendered.result.current.data?.map((word) => word.id)).size).toBe(1005);
    expect(rendered.backend.db.readsOf("user_vocabulary")).toHaveLength(2);
  });
});

describe("changing a saved word", () => {
  const saved = aUserVocabulary({
    id: vocabId(0),
    word_english: "recieve",
    word_arabic: "يستلم",
    sentence_english: "I recieve it.",
    sentence_text: "أستلمه.",
    tags: ["work"],
    word_family: "receive",
    word_audio_url: "https://e2e.supabase.co/old.mp3",
    sentence_audio_url: "https://e2e.supabase.co/old-sentence.mp3",
    repetitions: 7,
    interval_days: 30,
  });
  const edit: WordEdit = {
    word_english: "recieve",
    word_arabic: "يستلم",
    sentence_english: "I recieve it.",
    sentence_text: "أستلمه.",
    tags: ["work"],
  };

  const render = async () => {
    const rendered = renderHookWithProviders(
      () => ({
        list: useUserVocabulary(),
        update: useUpdateUserVocabulary(),
        remove: useDeleteUserVocabulary(),
        restore: useRestoreUserVocabulary(),
      }),
      { persona: "free", seed: (backend) => backend.db.seed("user_vocabulary", [saved, aUserVocabulary({ id: vocabId(1) })]) },
    );
    cleanup = rendered.cleanup;
    await waitFor(() => expect(rendered.result.current.list.isSuccess).toBe(true));
    const word = rendered.result.current.list.data!.find((row) => row.id === vocabId(0))!;
    const row = () => rendered.backend.db.rows("user_vocabulary").find((r) => r.id === vocabId(0));
    return { ...rendered, word, row };
  };

  it("keeps the schedule and drops what was made from the old spelling", async () => {
    const { result, word, row } = await render();
    await act(() => result.current.update.mutateAsync({ word, edit: { ...edit, word_english: "receive" } }));

    expect(row()).toMatchObject({
      word_english: "receive",
      repetitions: 7,
      interval_days: 30,
      // A recording of the typo would go on teaching it.
      word_audio_url: null,
      word_family: null,
      sentence_audio_url: "https://e2e.supabase.co/old-sentence.mp3",
    });
  });

  it("keeps the recording when only the meaning or the tags changed", async () => {
    const { result, word, row } = await render();
    await act(() => result.current.update.mutateAsync({ word, edit: { ...edit, word_arabic: "يتلقى", tags: null } }));

    expect(row()).toMatchObject({
      word_arabic: "يتلقى",
      tags: null,
      word_audio_url: "https://e2e.supabase.co/old.mp3",
      word_family: "receive",
    });
  });

  it("names a clash with another saved word", async () => {
    const { result, word, backend } = await render();
    backend.db.failWrites("user_vocabulary", 409, { code: "23505", message: "duplicate key value", details: null, hint: null });

    await act(async () => {
      await expect(
        result.current.update.mutateAsync({ word, edit: { ...edit, word_english: "receive" } }),
      ).rejects.toThrow(DUPLICATE_WORD_MESSAGE);
    });
  });

  it("puts a deleted word back whole, schedule and all", async () => {
    const { result, word, row } = await render();
    const before = { ...row() };
    await act(() => result.current.remove.mutateAsync(word.id));
    expect(row()).toBeUndefined();

    await act(() => result.current.restore.mutateAsync([word]));
    expect(row()).toMatchObject(before);
  });
});

describe("saving a word with its moment", () => {
  let cleanup: (() => void) | undefined;
  afterEach(() => cleanup?.());

  const word = { word_arabic: "زحمة", word_english: "traffic", source: "discover" };

  it("writes the clip and the seconds it was heard in", async () => {
    const rendered = renderHookWithProviders(() => ({ user: useAuth().user, add: useAddUserVocabulary() }), {
      persona: "free",
      seed: (backend) => backend.db.seed("discover_videos", [aDiscoverVideo({ id: videoId(0) })]),
    });
    cleanup = rendered.cleanup;
    await waitFor(() => expect(rendered.result.current.user).toBeTruthy());

    await act(async () => {
      await rendered.result.current.add.mutateAsync({
        ...word,
        moment_video_id: videoId(0),
        moment_start_ms: 4000,
        moment_end_ms: 7000,
        moment_title: "The long drive home",
      });
    });

    expect(rendered.backend.db.rows("user_vocabulary")[0]).toMatchObject({
      word_english: "traffic",
      moment_video_id: videoId(0),
      moment_start_ms: 4000,
      moment_end_ms: 7000,
      moment_title: "The long drive home",
    });
  });

  it("writes no moment for a word that has none", async () => {
    const rendered = renderHookWithProviders(() => ({ user: useAuth().user, add: useAddUserVocabulary() }), { persona: "free" });
    cleanup = rendered.cleanup;
    await waitFor(() => expect(rendered.result.current.user).toBeTruthy());

    await act(async () => {
      await rendered.result.current.add.mutateAsync(word);
    });

    expect(rendered.backend.db.rows("user_vocabulary")[0].moment_video_id ?? null).toBeNull();
  });
});
