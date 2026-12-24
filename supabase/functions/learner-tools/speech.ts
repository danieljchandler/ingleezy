/**
 * A learner's recording in, English text out: what the speaking tools share.
 *
 * Deepgram first, because it says when each word was spoken. Gemini keeps the
 * tools working in a project with no Deepgram key, but its times are good to a
 * second at best, so from there the words come back without them.
 */
import type { TimedWord } from "../_shared/fluencyMetricsCore.ts";
import { geminiAsrAvailable, geminiTranscribe } from "../_shared/geminiTranscribe.ts";
import { ToolError } from "./types.ts";

const DEEPGRAM_URL = "https://api.deepgram.com/v1/listen";
/** A minute of a browser's Opus or AAC is under 1.5 MB; past this it is not a take. */
export const MAX_AUDIO_BYTES = 4 * 1024 * 1024;

const AUDIO_TYPES = new Set(["audio/webm", "audio/mp4", "audio/ogg", "audio/wav", "audio/mpeg", "audio/aac", "audio/x-m4a"]);

export interface Recording {
  bytes: Uint8Array<ArrayBuffer>;
  mimeType: string;
}

export interface Heard {
  text: string;
  words: TimedWord[] | null;
  provider: "deepgram" | "gemini";
}

/** The recording in the body, or a refusal the learner can read. Size is checked before decoding. */
export function readRecording(body: Record<string, unknown>): Recording {
  const encoded = body.audioBase64;
  if (typeof encoded !== "string" || !encoded) {
    throw new ToolError("audio_required", "لم يصلنا التسجيل. سجّل مرة أخرى.");
  }
  if (encoded.length > Math.ceil(MAX_AUDIO_BYTES / 3) * 4) {
    throw new ToolError("audio_too_large", "التسجيل طويل جداً. سجّل دقيقة أو أقل.", 413);
  }
  let binary: string;
  try {
    binary = atob(encoded);
  } catch {
    throw new ToolError("bad_audio", "تعذّرت قراءة التسجيل. سجّل مرة أخرى.");
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const type = typeof body.mimeType === "string" ? body.mimeType.split(";")[0].trim().toLowerCase() : "";
  return { bytes, mimeType: AUDIO_TYPES.has(type) ? type : "audio/webm" };
}

async function deepgram({ bytes, mimeType }: Recording, key: string): Promise<Heard> {
  const params = new URLSearchParams({
    model: "nova-3",
    language: "en",
    punctuate: "true",
    smart_format: "true",
    // "um" and "uh" are part of what a fluency figure is about.
    filler_words: "true",
  });
  const response = await fetch(`${DEEPGRAM_URL}?${params}`, {
    method: "POST",
    headers: { Authorization: `Token ${key}`, "Content-Type": mimeType },
    body: bytes,
    signal: AbortSignal.timeout(40_000),
  });
  if (!response.ok) throw new Error(`Deepgram ${response.status}: ${(await response.text()).slice(0, 200)}`);
  const best = (await response.json())?.results?.channels?.[0]?.alternatives?.[0];
  const list: unknown[] = Array.isArray(best?.words) ? best.words : [];
  const words = list.flatMap((raw) => {
    const w = raw as { word?: unknown; punctuated_word?: unknown; start?: unknown; end?: unknown };
    const text = typeof w.punctuated_word === "string" ? w.punctuated_word : w.word;
    return typeof text === "string" && typeof w.start === "number" && typeof w.end === "number"
      ? [{ text, start: w.start, end: w.end }]
      : [];
  });
  return {
    text: typeof best?.transcript === "string" ? best.transcript.trim() : "",
    words: words.length > 0 ? words : null,
    provider: "deepgram",
  };
}

/** What the learner said. Silence is a ToolError, so no model is asked about nothing. */
export async function hearEnglish(recording: Recording): Promise<Heard> {
  const key = Deno.env.get("DEEPGRAM_API_KEY")?.trim();
  let heard: Heard | null = null;
  if (key) {
    try {
      heard = await deepgram(recording, key);
    } catch (err) {
      if (!geminiAsrAvailable()) throw err;
      console.warn("learner-tools: Deepgram failed, trying Gemini:", err instanceof Error ? err.message : err);
    }
  }
  heard ??= {
    text: (await geminiTranscribe(recording.bytes, recording.mimeType, "en")).text.trim(),
    words: null,
    provider: "gemini",
  };
  if (!/[A-Za-z]/.test(heard.text)) {
    throw new ToolError("no_speech", "لم نسمع كلاماً بالإنجليزية. اقترب من الميكروفون وحاول مرة أخرى.", 422);
  }
  return heard;
}

/** One line of model text: a non-empty string no longer than `max`, else null. */
export function line(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/\s+/g, " ").trim();
  return text && text.length <= max ? text : null;
}

/** A line that has to be written in Arabic letters. */
export const arabicLine = (value: unknown, max: number): string | null => {
  const text = line(value, max);
  return text && /[\u0621-\u064A]/.test(text) ? text : null;
};

/** A line that has to be English. */
export const englishLine = (value: unknown, max: number): string | null => {
  const text = line(value, max);
  return text && /[A-Za-z]/.test(text) && !/[\u0600-\u06FF]/.test(text) ? text : null;
};
