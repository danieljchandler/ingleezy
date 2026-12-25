import { supabase } from "@/integrations/supabase/client";
import type { LessonVoice } from "@/lib/lessonContent";

/**
 * Says one line of a lesson and settles when it has been said, so a dialogue
 * can be played line after line.
 *
 * Azure's voices when the backend has them; otherwise the device's own English
 * voices, picked by accent and kept apart by pitch when there is only one. With
 * neither, it throws, so the lesson can say there is no sound and show the text.
 */

const AZURE_VOICE: Record<LessonVoice, string> = {
  "us-f": "en-US-JennyNeural",
  "us-m": "en-US-GuyNeural",
  "gb-f": "en-GB-SoniaNeural",
  "gb-m": "en-GB-RyanNeural",
  "in-f": "en-IN-NeerjaNeural",
  "in-m": "en-IN-PrabhatNeural",
  "ph-f": "en-PH-RosaNeural",
  "ph-m": "en-PH-JamesNeural",
};

const REGION: Record<string, string> = { us: "en-US", gb: "en-GB", in: "en-IN", ph: "en-PH" };
const FEMALE = /female|woman|samantha|victoria|zira|jenny|aria|sonia|libby|heera|neerja|rosa|karen|moira|tessa|susan|hazel|google (us|uk english female)/i;
const MALE = /\bmale|\bman\b|david|mark|guy|ryan|george|daniel|alex|fred|ravi|prabhat|james|rishi|aaron/i;

const TIMEOUT_MS = 10_000;
const cache = new Map<string, string>();
/** Set once the backend says it has no voice service, so each line does not ask again. */
let azureOff = false;
let halt: (() => void) | null = null;

export interface SayOptions {
  voice?: LessonVoice;
  /** 1 is natural speed. */
  rate?: number;
}

export async function sayLine(text: string, { voice = "us-f", rate = 1 }: SayOptions = {}): Promise<void> {
  stopSaying();
  let stopped = false;
  halt = () => {
    stopped = true;
  };
  if (!azureOff) {
    const { data } = await supabase.auth.getSession();
    if (stopped) return;
    if (data.session) {
      try {
        const url = await azureUrl(text, voice, data.session.access_token);
        if (stopped) return;
        await playToEnd(url, rate);
        return;
      } catch (err) {
        if (stopped) return;
        console.warn("sayLine: using the device's voice:", err instanceof Error ? err.message : err);
      }
    }
  }
  if (stopped) return;
  await deviceSay(text, voice, rate);
}

export function stopSaying(): void {
  halt?.();
  halt = null;
  window.speechSynthesis?.cancel();
}

async function azureUrl(text: string, voice: LessonVoice, token: string): Promise<string> {
  const key = `${voice}|${text}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL as string}/functions/v1/azure-tts`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string,
    },
    body: JSON.stringify({ text, voice: AZURE_VOICE[voice] }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status === 503) azureOff = true;
  if (!res.ok || !(res.headers.get("content-type") ?? "").startsWith("audio/")) throw new Error(`azure-tts ${res.status}`);
  const url = URL.createObjectURL(await res.blob());
  cache.set(key, url);
  return url;
}

function playToEnd(url: string, rate: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const audio = new Audio(url);
    audio.playbackRate = rate;
    audio.onended = () => resolve();
    audio.onerror = () => reject(new Error("audio failed"));
    halt = () => {
      audio.pause();
      resolve();
    };
    audio.play().catch(reject);
  });
}

/** Chrome fills the list of voices a moment after the first ask. */
async function englishVoices(synth: SpeechSynthesis): Promise<SpeechSynthesisVoice[]> {
  const list = () => synth.getVoices().filter((v) => /^en/i.test(v.lang));
  if (list().length > 0) return list();
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, 1000);
    synth.addEventListener?.("voiceschanged", () => {
      clearTimeout(timer);
      resolve();
    }, { once: true });
  });
  return list();
}

/** The closest voice the device has: the accent first, then a man's or a woman's. */
export function pickDeviceVoice(
  voices: SpeechSynthesisVoice[],
  voice: LessonVoice,
): { voice: SpeechSynthesisVoice; pitch: number } | null {
  if (voices.length === 0) return null;
  const [region, gender] = voice.split("-");
  const sameAccent = (v: SpeechSynthesisVoice) => v.lang.replace("_", "-").toLowerCase() === REGION[region].toLowerCase();
  const american = (v: SpeechSynthesisVoice) => /^en[-_]us/i.test(v.lang);
  const wanted = gender === "f" ? FEMALE : MALE;
  const pool = [voices.filter(sameAccent), voices.filter(american), voices].find((p) => p.length > 0)!;
  const match = pool.find((v) => wanted.test(v.name));
  return { voice: match ?? pool[0], pitch: match ? 1 : gender === "f" ? 1.15 : 0.8 };
}

async function deviceSay(text: string, voice: LessonVoice, rate: number): Promise<void> {
  const synth = window.speechSynthesis;
  let stopped = false;
  halt = () => {
    stopped = true;
  };
  const picked = synth && pickDeviceVoice(await englishVoices(synth), voice);
  if (stopped) return;
  if (!picked) throw new Error("No English voice on this device");
  await new Promise<void>((resolve, reject) => {
    const speech = new SpeechSynthesisUtterance(text);
    speech.voice = picked.voice;
    speech.lang = picked.voice.lang;
    speech.pitch = picked.pitch;
    speech.rate = rate;
    // Some phones never report the end; do not leave a dialogue waiting on one.
    const timer = setTimeout(resolve, 4000 + text.length * 150);
    const settle = (then: () => void) => () => {
      clearTimeout(timer);
      then();
    };
    speech.onend = settle(resolve);
    speech.onerror = (e) =>
      settle(() => (e.error === "interrupted" || e.error === "canceled" ? resolve() : reject(new Error(e.error))))();
    halt = () => {
      synth.cancel();
      settle(resolve)();
    };
    synth.speak(speech);
  });
}

/** For tests. */
export function resetLessonVoice(): void {
  cache.clear();
  azureOff = false;
  halt = null;
}
