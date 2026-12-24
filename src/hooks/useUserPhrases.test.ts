import { act, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { renderHookWithProviders } from "@/test/support/react/harness";
import { aUserPhrase, daysAgo, many, phraseId, TEST_USER_ID } from "@/test/support/factories";
import { useDeleteUserPhrase, useRestoreUserPhrase, useUpdateUserPhrase, useUserPhrases } from "./useUserPhrases";

/**
 * The learner's saved phrases, against the in-memory backend, so a filter on
 * the wrong column shows as a wrong list and not as a passing mock.
 */

let cleanup: (() => void) | undefined;
afterEach(() => cleanup?.());

const OTHER_USER = "00000000-0000-4000-8000-000000000009";

const render = async (rows: Record<string, unknown>[], mixAll = false) => {
  const rendered = renderHookWithProviders(
    () => ({
      list: useUserPhrases(mixAll),
      update: useUpdateUserPhrase(),
      remove: useDeleteUserPhrase(),
      restore: useRestoreUserPhrase(),
    }),
    { persona: "free", seed: (backend) => backend.db.seed("user_phrases", rows) },
  );
  cleanup = rendered.cleanup;
  await waitFor(() => expect(rendered.result.current.list.isSuccess).toBe(true));
  return rendered;
};

describe("the list", () => {
  const rows = [
    aUserPhrase({ id: phraseId(0), phrase_english: "older", created_at: daysAgo(5) }),
    aUserPhrase({ id: phraseId(1), phrase_english: "newer", created_at: daysAgo(1) }),
    aUserPhrase({ id: phraseId(2), phrase_english: "egyptian", dialect: "Egyptian", created_at: daysAgo(9) }),
    aUserPhrase({ id: phraseId(3), phrase_english: "not mine", user_id: OTHER_USER }),
  ];

  it("is the learner's own, in the active dialect, newest first", async () => {
    const { result } = await render(rows);
    expect(result.current.list.data?.map((phrase) => phrase.phrase_english)).toEqual(["newer", "older"]);
  });

  it("covers every dialect when mixed", async () => {
    const { result } = await render(rows, true);
    expect(result.current.list.data?.map((phrase) => phrase.phrase_english)).toEqual(["newer", "older", "egyptian"]);
  });

  it("reads past the thousand rows an unbounded select stops at", async () => {
    const created_at = daysAgo(1);
    const { result } = await render(many(aUserPhrase, 1001, (index) => ({ id: phraseId(index), user_id: TEST_USER_ID, created_at })));
    expect(new Set(result.current.list.data?.map((phrase) => phrase.id)).size).toBe(1001);
  });
});

describe("changing a saved phrase", () => {
  const saved = aUserPhrase({
    id: phraseId(0),
    phrase_english: "How is it going",
    phrase_arabic: "شخبارك",
    phonetic_ar: "هاو از ات قوينق",
    phrase_audio_url: "https://e2e.supabase.co/old.mp3",
    repetitions: 4,
  });

  it("keeps the schedule and drops the recording of the old wording", async () => {
    const { result, backend } = await render([saved]);
    await act(() =>
      result.current.update.mutateAsync({
        phrase: result.current.list.data![0],
        edit: { phrase_english: "How's it going?", phrase_arabic: "شخبارك", notes: null },
      }),
    );

    expect(backend.db.rows("user_phrases")[0]).toMatchObject({
      phrase_english: "How's it going?",
      phrase_audio_url: null,
      phonetic_ar: null,
      repetitions: 4,
    });
  });

  it("puts a deleted phrase back whole", async () => {
    const { result, backend } = await render([saved]);
    const phrase = result.current.list.data![0];
    const before = { ...backend.db.rows("user_phrases")[0] };
    await act(() => result.current.remove.mutateAsync(phrase.id));
    expect(backend.db.rows("user_phrases")).toHaveLength(0);

    await act(() => result.current.restore.mutateAsync(phrase));
    expect(backend.db.rows("user_phrases")).toEqual([before]);
  });
});
