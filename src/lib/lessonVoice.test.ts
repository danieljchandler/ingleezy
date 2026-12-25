import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getSession = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { getSession: () => getSession() } } }));

import { pickDeviceVoice, resetLessonVoice, sayLine, stopSaying } from "./lessonVoice";

const voice = (name: string, lang: string) => ({ name, lang }) as SpeechSynthesisVoice;

describe("choosing one of the device's voices", () => {
  const voices = [voice("Samantha", "en-US"), voice("Alex", "en_US"), voice("Daniel", "en-GB")];

  it("goes by accent, then by a man's or a woman's", () => {
    expect(pickDeviceVoice(voices, "us-m")).toEqual({ voice: voices[1], pitch: 1 });
    expect(pickDeviceVoice(voices, "gb-m")).toEqual({ voice: voices[2], pitch: 1 });
  });

  it("falls back to American, and tells two speakers apart by pitch", () => {
    expect(pickDeviceVoice(voices, "ph-f")?.voice.name).toBe("Samantha");
    const one = [voice("English", "en-AU")];
    expect(pickDeviceVoice(one, "us-f")!.pitch).toBeGreaterThan(pickDeviceVoice(one, "us-m")!.pitch);
  });

  it("has nothing to give when there are none", () => {
    expect(pickDeviceVoice([], "us-f")).toBeNull();
  });
});

describe("saying a line", () => {
  const spoken: Array<{ text: string; rate: number; onend?: () => void }> = [];
  let voices: SpeechSynthesisVoice[];
  const cancel = vi.fn();

  beforeEach(() => {
    spoken.length = 0;
    voices = [voice("Samantha", "en-US")];
    cancel.mockReset();
    resetLessonVoice();
    getSession.mockResolvedValue({ data: { session: null } });
    vi.stubGlobal("SpeechSynthesisUtterance", class { constructor(public text: string) {} });
    vi.stubGlobal("speechSynthesis", {
      getVoices: () => voices,
      cancel,
      speak: (u: (typeof spoken)[number]) => {
        spoken.push(u);
      },
    });
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("uses the device for a visitor and settles when it has been said", async () => {
    const done = sayLine("Hello", { rate: 0.75 });
    await vi.waitFor(() => expect(spoken).toHaveLength(1));
    expect(spoken[0]).toMatchObject({ text: "Hello", rate: 0.75 });
    spoken[0].onend!();
    await expect(done).resolves.toBeUndefined();
  });

  it("asks the backend once, then stops asking when it has no voice service", async () => {
    getSession.mockResolvedValue({ data: { session: { access_token: "t" } } });
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 503 }));
    vi.stubGlobal("fetch", fetchMock);
    for (const n of [1, 2]) {
      const done = sayLine("Hello");
      await vi.waitFor(() => expect(spoken).toHaveLength(n));
      spoken[n - 1].onend!();
      await done;
    }
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("settles a line that is stopped, so a dialogue is not left hanging", async () => {
    const done = sayLine("Hello");
    await vi.waitFor(() => expect(spoken).toHaveLength(1));
    stopSaying();
    await expect(done).resolves.toBeUndefined();
    expect(cancel).toHaveBeenCalled();
  });

  it("says so when the device has no English voice", async () => {
    voices = [voice("Majed", "ar-SA")];
    await expect(sayLine("Hello")).rejects.toThrow(/No English voice/);
  }, 5000);
});
