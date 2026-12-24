import { act, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { renderHookWithProviders } from "@/test/support/react/harness";
import { aDiscoverVideo, videoId } from "@/test/support/factories";
import { isAlreadySaved } from "@/lib/clipMoment";
import { useAuth } from "./useAuth";
import { useAddUserPhrase } from "./useUserPhrases";

/** Saving a line from a clip: the phrase keeps the seconds it was heard in. */

const line = { phrase_arabic: "الزحمة كانت فظيعة.", phrase_english: "The traffic was terrible.", source: "discover" };
const moment = { moment_video_id: videoId(0), moment_start_ms: 4000, moment_end_ms: 7000, moment_title: "A clip" };

describe("useAddUserPhrase", () => {
  let cleanup: (() => void) | undefined;
  afterEach(() => cleanup?.());

  const render = async () => {
    const rendered = renderHookWithProviders(() => ({ user: useAuth().user, add: useAddUserPhrase() }), {
      persona: "free",
      seed: (backend) => backend.db.seed("discover_videos", [aDiscoverVideo({ id: videoId(0) })]),
    });
    cleanup = rendered.cleanup;
    await waitFor(() => expect(rendered.result.current.user).toBeTruthy());
    return rendered;
  };

  it("writes the moment beside the line", async () => {
    const { result, backend } = await render();
    await act(async () => {
      await result.current.add.mutateAsync({ ...line, ...moment });
    });
    expect(backend.db.rows("user_phrases")[0]).toMatchObject({ ...line, ...moment });
  });

  it("fails in a way that says the line is already there", async () => {
    const { result, backend } = await render();
    backend.db.failNextWrite("user_phrases", 409, { code: "23505", message: "duplicate key value" });
    await act(async () => {
      const error = await result.current.add.mutateAsync(line).catch((e: unknown) => e);
      expect(isAlreadySaved(error)).toBe(true);
    });
  });
});
