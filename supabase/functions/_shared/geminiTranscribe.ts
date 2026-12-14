// Speech-to-text on Gemini, for a project with no Deepgram key.
//
// Every transcription path was written against Deepgram (and, for Arabic,
// Soniox / Munsit / Fanar). A backend running on a free Gemini key alone has
// none of those, so the audio downloaded fine and the pipeline then died on
// "DEEPGRAM_API_KEY not configured". Gemini takes audio (and video) natively,
// so with GEMINI_API_KEY set this gives every caller a working fallback.
//
// What it returns is utterance-shaped, like Deepgram's `utterances`: a list of
// { text, start, end } in seconds. Gemini's timestamps are coarser than
// Deepgram's word timings (good to a second or so), which is fine for line
// highlighting and is why Deepgram stays first whenever its key exists.
//
// Small files go inline. Anything over INLINE_LIMIT_BYTES goes through the
// Files API (resumable upload, wait for ACTIVE, then delete), because
// generateContent rejects inline payloads over ~20MB and base64 adds a third.

import { MODEL_IDS } from './modelRegistry.ts';

export const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com';

/** Raw bytes allowed inline; base64 of this stays under the 20MB request cap. */
export const INLINE_LIMIT_BYTES = 14 * 1024 * 1024;

const REQUEST_TIMEOUT_MS = 5 * 60 * 1000;
const FILE_ACTIVE_TIMEOUT_MS = 2 * 60 * 1000;
const FILE_POLL_MS = 2000;

export interface GeminiSegment {
  text: string;
  /** Seconds from the start of the media. */
  start: number;
  end: number;
}

export interface GeminiTranscript {
  text: string;
  segments: GeminiSegment[];
}

export type TranscribeLanguage = 'en' | 'ar';

/** True when Gemini speech-to-text can run in this project. */
export function geminiAsrAvailable(): boolean {
  return Boolean(Deno.env.get('GEMINI_API_KEY')?.trim());
}

/** The bare Gemini model id (no `google/` prefix) used for transcription. */
export function geminiAsrModel(): string {
  const configured = Deno.env.get('GEMINI_ASR_MODEL')?.trim() || MODEL_IDS.GEMINI_FLASH;
  return configured.replace(/^google\//, '');
}

/**
 * A media type Gemini accepts. Parameters (`; codecs=...`) are dropped and an
 * unlabelled download is treated as MP4, which is what download-media returns.
 */
export function normalizeMimeType(contentType: string | null | undefined): string {
  const base = (contentType ?? '').split(';')[0].trim().toLowerCase();
  if (!base || base === 'application/octet-stream' || base === 'binary/octet-stream') return 'audio/mp4';
  if (base === 'audio/mp3') return 'audio/mpeg';
  if (base === 'audio/x-m4a' || base === 'audio/m4a') return 'audio/mp4';
  if (base === 'audio/x-wav' || base === 'audio/wave') return 'audio/wav';
  return base;
}

/**
 * What to pull out of the media: the spoken words (default), or the English
 * text shown on screen, for a clip whose sound is only music.
 */
export type GeminiTask = 'speech' | 'screen_text';

function screenTextPrompt(): string {
  return [
    'This is a short social-media video. Read the English text shown ON SCREEN: captions, text overlays, titles and subtitles.',
    'Give one segment per caption or text block, in the order they appear, with `start` and `end` as the seconds (numbers, e.g. 3.5) during which it is visible.',
    'When the same caption stays on screen across many frames, give it once. When a caption builds up word by word, give only its finished form.',
    'Copy the text exactly as written, keeping its punctuation and emoji out. Ignore watermarks, usernames, handles, the app\'s own buttons and logos, and text in other languages.',
    'Do not transcribe speech, describe the scene, or translate. If no English text appears on screen, return an empty `segments` list.',
  ].join('\n');
}

function prompt(language: TranscribeLanguage): string {
  const lang = language === 'en'
    ? 'English'
    : 'Arabic (keep the speaker\'s dialect exactly as spoken; do NOT convert it to Modern Standard Arabic)';
  return [
    `Transcribe the speech in this recording verbatim. The language is ${lang}.`,
    'Split it into segments of one sentence or natural utterance each, in order.',
    'For each segment give `start` and `end` as seconds from the beginning of the recording (numbers, e.g. 12.5).',
    'Punctuate normally. Transcribe only what is spoken: no on-screen text, no descriptions of music or sounds, no speaker labels, no translation.',
    'If nothing is spoken, return an empty `segments` list.',
  ].join('\n');
}

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    segments: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          text: { type: 'STRING' },
          start: { type: 'NUMBER' },
          end: { type: 'NUMBER' },
        },
        required: ['text', 'start', 'end'],
      },
    },
  },
  required: ['segments'],
};

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function errorText(resp: Response): Promise<string> {
  const body = await resp.text().catch(() => '');
  return body.slice(0, 300);
}

interface GeminiFile {
  name: string;
  uri: string;
  state?: 'PROCESSING' | 'ACTIVE' | 'FAILED';
}

/** Upload through the Files API; returns the file's name and URI once ACTIVE. */
async function uploadFile(
  bytes: Uint8Array<ArrayBuffer>,
  mimeType: string,
  apiKey: string,
): Promise<{ name: string; uri: string }> {
  const start = await fetch(`${GEMINI_API_BASE}/upload/v1beta/files`, {
    method: 'POST',
    headers: {
      'x-goog-api-key': apiKey,
      'X-Goog-Upload-Protocol': 'resumable',
      'X-Goog-Upload-Command': 'start',
      'X-Goog-Upload-Header-Content-Length': String(bytes.byteLength),
      'X-Goog-Upload-Header-Content-Type': mimeType,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ file: { display_name: 'ingleezy-transcription' } }),
  });
  const uploadUrl = start.headers.get('x-goog-upload-url');
  if (!start.ok || !uploadUrl) {
    throw new Error(`Gemini file upload start failed (${start.status}): ${await errorText(start)}`);
  }

  const upload = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      'X-Goog-Upload-Offset': '0',
      'X-Goog-Upload-Command': 'upload, finalize',
    },
    body: bytes,
  });
  if (!upload.ok) {
    throw new Error(`Gemini file upload failed (${upload.status}): ${await errorText(upload)}`);
  }
  let file = (await upload.json())?.file as GeminiFile | undefined;
  if (!file?.name || !file?.uri) throw new Error('Gemini file upload returned no file');

  const deadline = Date.now() + FILE_ACTIVE_TIMEOUT_MS;
  while (file.state === 'PROCESSING') {
    if (Date.now() > deadline) throw new Error('Gemini file never became ACTIVE');
    await new Promise((r) => setTimeout(r, FILE_POLL_MS));
    const poll = await fetch(`${GEMINI_API_BASE}/v1beta/${file.name}`, {
      headers: { 'x-goog-api-key': apiKey },
    });
    if (!poll.ok) throw new Error(`Gemini file status failed (${poll.status}): ${await errorText(poll)}`);
    file = await poll.json() as GeminiFile;
  }
  if (file.state === 'FAILED') throw new Error('Gemini could not process the uploaded media');
  return { name: file.name, uri: file.uri };
}

function parseSegments(raw: string): GeminiSegment[] {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '').trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error(`Gemini transcription was not JSON: ${cleaned.slice(0, 120)}`);
  }
  const list = (parsed as { segments?: unknown })?.segments;
  if (!Array.isArray(list)) return [];
  const out: GeminiSegment[] = [];
  for (const item of list) {
    const text = typeof item?.text === 'string' ? item.text.trim() : '';
    if (!text) continue;
    const start = Math.max(0, Number(item?.start) || 0);
    const end = Math.max(start, Number(item?.end) || start);
    out.push({ text, start, end });
  }
  return out;
}

/**
 * Transcribe audio or video bytes with Gemini, or with task 'screen_text'
 * read the English text shown on screen in a video.
 * Throws with a readable message on any upstream failure.
 */
export async function geminiTranscribe(
  audio: ArrayBuffer | Uint8Array,
  contentType: string | null | undefined,
  language: TranscribeLanguage,
  task: GeminiTask = 'speech',
): Promise<GeminiTranscript> {
  const apiKey = Deno.env.get('GEMINI_API_KEY')?.trim();
  if (!apiKey) throw new Error('No speech-to-text key configured: set DEEPGRAM_API_KEY or GEMINI_API_KEY');

  const bytes: Uint8Array<ArrayBuffer> = audio instanceof Uint8Array ? new Uint8Array(audio) : new Uint8Array(audio);
  if (bytes.byteLength === 0) throw new Error('No audio to transcribe');
  const mimeType = normalizeMimeType(contentType);
  const model = geminiAsrModel();

  let mediaPart: Record<string, unknown>;
  let uploaded: { name: string; uri: string } | null = null;
  if (bytes.byteLength <= INLINE_LIMIT_BYTES) {
    mediaPart = { inline_data: { mime_type: mimeType, data: toBase64(bytes) } };
  } else {
    uploaded = await uploadFile(bytes, mimeType, apiKey);
    mediaPart = { file_data: { mime_type: mimeType, file_uri: uploaded.uri } };
  }

  try {
    const resp = await fetch(`${GEMINI_API_BASE}/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [mediaPart, { text: task === 'screen_text' ? screenTextPrompt() : prompt(language) }] }],
        generationConfig: {
          temperature: 0,
          responseMimeType: 'application/json',
          responseSchema: RESPONSE_SCHEMA,
        },
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!resp.ok) {
      throw new Error(`Gemini transcription ${resp.status}: ${await errorText(resp)}`);
    }
    const data = await resp.json();
    const parts = data?.candidates?.[0]?.content?.parts;
    const raw = Array.isArray(parts)
      ? parts.map((p: { text?: string }) => (typeof p?.text === 'string' ? p.text : '')).join('')
      : '';
    if (!raw.trim()) {
      const reason = data?.candidates?.[0]?.finishReason ?? data?.promptFeedback?.blockReason ?? 'empty';
      throw new Error(`Gemini transcription returned nothing (${reason})`);
    }
    const segments = parseSegments(raw);
    return { text: segments.map((s) => s.text).join(' '), segments };
  } finally {
    if (uploaded) {
      // Best effort: files expire on their own after 48h anyway.
      fetch(`${GEMINI_API_BASE}/v1beta/${uploaded.name}`, {
        method: 'DELETE',
        headers: { 'x-goog-api-key': apiKey },
      }).then((r) => r.body?.cancel(), () => {});
    }
  }
}

/**
 * Word timings estimated from segment timings, for callers that expect
 * Deepgram's `words` array. Each segment's span is shared out across its words
 * in proportion to their length.
 */
export function estimateWords(segments: GeminiSegment[]): Array<{ text: string; start: number; end: number }> {
  const words: Array<{ text: string; start: number; end: number }> = [];
  for (const seg of segments) {
    const tokens = seg.text.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) continue;
    const total = tokens.reduce((n, t) => n + t.length, 0) || tokens.length;
    const span = Math.max(0, seg.end - seg.start);
    let cursor = seg.start;
    for (const token of tokens) {
      const dur = span * (token.length / total);
      const start = Math.round(cursor * 1000) / 1000;
      cursor += dur;
      words.push({ text: token, start, end: Math.round(cursor * 1000) / 1000 });
    }
  }
  return words;
}
