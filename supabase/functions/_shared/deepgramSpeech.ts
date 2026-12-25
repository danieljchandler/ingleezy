/**
 * An English voice from the Deepgram key the app already has for transcription.
 *
 * The voices of choice are ElevenLabs and Azure. A project with neither key
 * had no English voice at all: every Listen button failed. This is what
 * answers there. English only: Deepgram's voices cannot read Arabic.
 *
 * https://developers.deepgram.com/docs/text-to-speech
 */
import { EMPTY_USAGE } from "./llmUsageCore.ts";
import { logLlmUsage } from "./llmUsageLogger.ts";

const SPEAK_URL = "https://api.deepgram.com/v1/speak";
const TIMEOUT_MS = 20_000;

/** The Azure voice a caller names, and the nearest American voice here. */
const VOICES: Record<string, string> = {
  "en-US-JennyNeural": "aura-2-thalia-en",
  "en-US-GuyNeural": "aura-2-apollo-en",
  "en-US-AriaNeural": "aura-2-helena-en",
};
const DEFAULT_VOICE = VOICES["en-US-JennyNeural"];
export const DEEPGRAM_ENGLISH_VOICES = Object.values(VOICES);

/** What an English voice can say of this text: the Arabic taken out, or null when nothing English is left. */
export function englishToSpeak(text: string): string | null {
  const english = text
    .replace(/[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]+/g, " ")
    // Brackets and quotes that only held Arabic.
    .replace(/\(\s*\)|\[\s*\]|«\s*»|"\s+"/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return /[A-Za-z0-9]/.test(english) ? english : null;
}

export const deepgramSpeechAvailable = (): boolean => !!Deno.env.get("DEEPGRAM_API_KEY")?.trim();

/**
 * MP3 of `text` (48 kbps, 24 kHz). `voice` is one of ours or the Azure name it
 * stands in for; anything else gets the default. Throws on failure.
 */
export async function synthesizeDeepgram(text: string, voice = "", functionName = "deepgram-speech"): Promise<Uint8Array<ArrayBuffer>> {
  const key = Deno.env.get("DEEPGRAM_API_KEY")?.trim();
  if (!key) throw new Error("DEEPGRAM_API_KEY missing");
  const english = englishToSpeak(text);
  if (!english) throw new Error("Deepgram TTS: no English to say");
  const model = DEEPGRAM_ENGLISH_VOICES.includes(voice) ? voice : VOICES[voice] ?? DEFAULT_VOICE;
  const params = new URLSearchParams({ model, encoding: "mp3", bit_rate: "48000" });
  const response = await fetch(`${SPEAK_URL}?${params}`, {
    method: "POST",
    headers: { Authorization: `Token ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ text: english }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Deepgram TTS ${response.status}: ${(await response.text()).slice(0, 200)}`);
  const audio = new Uint8Array(await response.arrayBuffer());
  logLlmUsage({ functionName, model, provider: "deepgram", usage: EMPTY_USAGE, units: english.length, unitKind: "characters" });
  return audio;
}
