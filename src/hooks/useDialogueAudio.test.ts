import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const sayLine = vi.fn();
const stopSaying = vi.fn();
vi.mock("@/lib/lessonVoice", () => ({ sayLine: (...a: unknown[]) => sayLine(...a), stopSaying: () => stopSaying() }));

import { useDialogueAudio } from "./useDialogueAudio";

const dialogue = {
  speakers: [{ name: "Sara", voice: "us-f" as const }, { name: "Raj", voice: "in-m" as const }],
  lines: [{ s: 0, en: "Hi", ar: "س" }, { s: 1, en: "Hello", ar: "س" }],
  questions: [],
};

describe("playing a dialogue", () => {
  beforeEach(() => {
    sayLine.mockReset().mockResolvedValue(undefined);
    stopSaying.mockReset();
  });

  it("says each line in its speaker's voice, then counts as heard", async () => {
    const { result } = renderHook(() => useDialogueAudio(dialogue));
    await act(() => result.current.play(0.75));
    expect(sayLine.mock.calls).toEqual([["Hi", { voice: "us-f", rate: 0.75 }], ["Hello", { voice: "in-m", rate: 0.75 }]]);
    expect(result.current).toMatchObject({ playing: false, heard: true, failed: false });
  });

  it("stops where it is, without going on to the next line", async () => {
    let finish = () => {};
    sayLine.mockImplementation(() => new Promise<void>((r) => (finish = r)));
    const { result } = renderHook(() => useDialogueAudio(dialogue));
    act(() => void result.current.play());
    await waitFor(() => expect(result.current.line).toBe(0));
    act(() => result.current.stop());
    await act(async () => finish());
    expect(sayLine).toHaveBeenCalledTimes(1);
    expect(result.current).toMatchObject({ playing: false, heard: false });
  });

  it("reports a device that cannot speak", async () => {
    sayLine.mockRejectedValue(new Error("none"));
    const { result } = renderHook(() => useDialogueAudio(dialogue));
    await act(() => result.current.play());
    expect(result.current).toMatchObject({ playing: false, failed: true, heard: false });
  });
});
