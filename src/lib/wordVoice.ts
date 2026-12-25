/**
 * Say one English word in a given voice, for the ear-training page.
 *
 * Azure's voices for a signed-in learner, whose session `azure-tts` counts
 * against. The page is open to visitors too, and for them, or when Azure fails,
 * the browser's own American voice says it. When neither can, this throws, so
 * the page can say there is no sound instead of asking about silence.
 */
import { supabase } from "@/integrations/supabase/client";
import type { Voice } from "@/lib/perceptionPairs";

const TIMEOUT_MS = 10_000;
const cache = new Map<string, string>();
let current: HTMLAudioElement | null = null;

export async function sayWord(word: string, voice: Voice): Promise<void> {
  stopWord();
  const { data } = await supabase.auth.getSession();
  if (data.session) {
    try {
      const audio = new Audio(await azureUrl(word, voice, data.session.access_token));
      current = audio;
      await audio.play();
      return;
    } catch (err) {
      // Another word was asked for while this one was loading.
      if (err instanceof Error && err.name === "AbortError") return;
      console.warn("sayWord: using the browser's voice:", err instanceof Error ? err.message : err);
    }
  }
  await browserSay(word);
}

export function stopWord(): void {
  current?.pause();
  current = null;
  window.speechSynthesis?.cancel();
}

async function azureUrl(word: string, voice: Voice, token: string): Promise<string> {
  const key = `${voice}|${word}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL as string}/functions/v1/azure-tts`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string,
    },
    body: JSON.stringify({ text: word, voice }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok || !(res.headers.get("content-type") ?? "").startsWith("audio/")) throw new Error(`azure-tts ${res.status}`);
  const url = URL.createObjectURL(await res.blob());
  cache.set(key, url);
  return url;
}

/** Chrome fills the list of voices a moment after the first ask. */
async function americanVoice(synth: SpeechSynthesis): Promise<SpeechSynthesisVoice | undefined> {
  const pick = () => {
    const voices = synth.getVoices();
    return voices.find((v) => /^en[-_]US/i.test(v.lang)) ?? voices.find((v) => /^en/i.test(v.lang));
  };
  const now = pick();
  if (now) return now;
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, 1000);
    synth.addEventListener?.("voiceschanged", () => {
      clearTimeout(timer);
      resolve();
    }, { once: true });
  });
  return pick();
}

async function browserSay(word: string): Promise<void> {
  const synth = window.speechSynthesis;
  const voice = synth && (await americanVoice(synth));
  if (!voice) throw new Error("No English voice on this device");
  await new Promise<void>((resolve, reject) => {
    const speech = new SpeechSynthesisUtterance(word);
    speech.voice = voice;
    speech.lang = voice.lang;
    speech.rate = 0.9;
    speech.onstart = () => resolve();
    speech.onend = () => resolve();
    speech.onerror = (e) => (e.error === "interrupted" || e.error === "canceled" ? resolve() : reject(new Error(e.error)));
    synth.speak(speech);
  });
}

/** For tests. */
export function clearWordVoiceCache(): void {
  cache.clear();
}
