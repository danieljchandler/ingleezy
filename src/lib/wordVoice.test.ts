import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { supabase } from "@/integrations/supabase/client";
import { clearWordVoiceCache, sayWord } from "./wordVoice";

type Session = Awaited<ReturnType<typeof supabase.auth.getSession>>;

let signedIn = true;
let azureOk = true;
let voices: { lang: string }[] = [];
const played: string[] = [];
const spoken: { text: string; voice: { lang: string } }[] = [];
const fetchMock = vi.fn(async (_url: string, _init: RequestInit) =>
  azureOk
    ? new Response(new Blob(["mp3"]), { headers: { "content-type": "audio/mpeg" } })
    : new Response("{}", { status: 500, headers: { "content-type": "application/json" } }),
);

beforeEach(() => {
  signedIn = true;
  azureOk = true;
  voices = [{ lang: "ar-SA" }, { lang: "en-GB" }, { lang: "en-US" }];
  played.length = 0;
  spoken.length = 0;
  fetchMock.mockClear();
  clearWordVoiceCache();
  vi.spyOn(supabase.auth, "getSession").mockImplementation(
    async () => ({ data: { session: signedIn ? { access_token: "jwt" } : null }, error: null }) as Session,
  );
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("Audio", class {
    constructor(private url: string) {}
    play = async () => void played.push(this.url);
    pause = () => {};
  });
  vi.stubGlobal("speechSynthesis", {
    getVoices: () => voices,
    cancel: () => {},
    speak: (u: { text: string; voice: { lang: string }; onstart: () => void }) => {
      spoken.push(u);
      u.onstart();
    },
  });
  vi.stubGlobal("SpeechSynthesisUtterance", class {
    constructor(public text: string) {}
  });
  URL.createObjectURL = vi.fn(() => "blob:word");
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("sayWord", () => {
  it("asks Azure in the chosen voice, once per word and voice", async () => {
    await sayWord("ship", "en-US-GuyNeural");
    await sayWord("ship", "en-US-GuyNeural");
    await sayWord("ship", "en-US-JennyNeural");
    expect(played).toHaveLength(3);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(fetchMock.mock.calls[0][1].body))).toEqual({ text: "ship", voice: "en-US-GuyNeural" });
  });

  it("uses the browser's American voice for a visitor", async () => {
    signedIn = false;
    await sayWord("ship", "en-US-GuyNeural");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(spoken[0]).toMatchObject({ text: "ship", voice: { lang: "en-US" } });
  });

  it("falls back to the browser when Azure fails", async () => {
    azureOk = false;
    await sayWord("sheep", "en-US-AriaNeural");
    expect(spoken[0].text).toBe("sheep");
  });

  it("throws rather than reading English with an Arabic voice", async () => {
    azureOk = false;
    voices = [{ lang: "ar-SA" }];
    await expect(sayWord("sheep", "en-US-AriaNeural")).rejects.toThrow("No English voice");
    expect(spoken).toHaveLength(0);
  });
});
