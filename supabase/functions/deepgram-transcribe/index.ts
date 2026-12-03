import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { enforceDailyCap } from "../_shared/usageCap.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { estimateWords, geminiAsrAvailable, geminiTranscribe } from "../_shared/geminiTranscribe.ts";
import {
  assertContentLengthWithin,
  assertOwnStorageUrl,
  BlockedUrlError,
  capStream,
  MAX_FETCH_BYTES,
  readBodyCapped,
  ResponseTooLargeError,
  safeFetch,
} from "../_shared/safeFetch.ts";


const DEEPGRAM_TIMEOUT_MS = 5 * 60 * 1000;

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  // Free-tier daily cap (anonymous → 401, paid/admin unlimited).
  const cap = await enforceDailyCap(req, 'deepgram-transcribe', 30, corsHeaders);
  if (cap.limited) return cap.response;

  // Authenticate user
  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
  try {
    const supabaseAuth = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } }
    );
    const { data: { user }, error: userError } = await supabaseAuth.auth.getUser();
    if (userError || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }
    // The language is per-call now that the app transcribes both directions:
    // an English meme's audio came back as garbled Arabic while this was
    // pinned. Arabic stays the default so the Arabic-era callers (tutor
    // upload, Transcribe) are unaffected until they flip.
    const language = (raw: unknown): "en" | "ar" => (raw === "en" || raw === "ar" ? raw : "ar");

    const DEEPGRAM_API_KEY = Deno.env.get("DEEPGRAM_API_KEY")?.trim();
    if (!DEEPGRAM_API_KEY) {
      if (!geminiAsrAvailable()) {
        console.error("No speech-to-text key: DEEPGRAM_API_KEY and GEMINI_API_KEY are both unset");
        throw new Error("No speech-to-text key configured: set DEEPGRAM_API_KEY or GEMINI_API_KEY");
      }
      return await transcribeWithGemini(req, language, corsHeaders);
    }
    const paramsFor = (lang: string) =>
      new URLSearchParams({
        model: "nova-3",
        language: lang,
        diarize: "true",
        punctuate: "true",
        smart_format: "true",
      });

    const contentType = req.headers.get("content-type") || "";

    console.log("Sending request to Deepgram API...");
    const startTime = Date.now();

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), DEEPGRAM_TIMEOUT_MS);

    let response: Response;

    if (contentType.includes("application/json")) {
      // URL-based input: fetch the file from storage and stream it directly to
      // Deepgram. Streaming (body: audioResponse.body) avoids buffering the
      // entire file in edge function memory, so large video files work fine.
      const body = await req.json();
      const { audioUrl, keyterms } = body;
      const baseDeepgramParams = paramsFor(language(body?.language));

      // Deepgram Nova-3 Keyterm Prompting: boost recognition of known vocabulary.
      // Pass lesson word list from the caller (e.g. current lesson's Arabic words).
      // Each keyterm is appended as a separate URL param: keyterm=<word>:<boost>
      // Max 100 keyterms per request; boost factor 1.0–10.0 (we use 2 as default).
      const deepgramParams = new URLSearchParams(baseDeepgramParams);
      if (Array.isArray(keyterms) && keyterms.length > 0) {
        const validKeyterms = keyterms
          .filter((k: unknown): k is string => typeof k === 'string' && k.trim().length > 0)
          .slice(0, 100);
        for (const term of validKeyterms) {
          deepgramParams.append('keyterm', `${term.trim()}:2`);
        }
        console.log(`Deepgram: ${validKeyterms.length} keyterms added for vocabulary boost`);
      }
      const deepgramUrl = `https://api.deepgram.com/v1/listen?${deepgramParams}`;

      if (!audioUrl) {
        return new Response(
          JSON.stringify({ error: "audioUrl is required for JSON requests" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      // Only audio in this app's own storage may be fetched on a caller's behalf.
      try {
        assertOwnStorageUrl(audioUrl);
      } catch {
        return new Response(
          JSON.stringify({ error: "audioUrl must point to this app's storage" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      let audioResponse: Response;
      try {
        ({ response: audioResponse } = await safeFetch(audioUrl));
        if (audioResponse.ok) assertContentLengthWithin(audioResponse, MAX_FETCH_BYTES);
      } catch (e) {
        if (e instanceof ResponseTooLargeError) {
          return new Response(
            JSON.stringify({ error: "Audio file is too large" }),
            { status: 413, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
        console.error("deepgram-transcribe: audio fetch refused or failed:", e instanceof BlockedUrlError ? e.message : e);
        return new Response(
          JSON.stringify({ error: "Failed to fetch audio" }),
          { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      if (!audioResponse.ok || !audioResponse.body) {
        console.error(`Failed to fetch audio from storage: ${audioResponse.status}`);
        return new Response(
          JSON.stringify({ error: "Failed to fetch audio" }),
          { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const audioContentType = audioResponse.headers.get("content-type") || "audio/mpeg";
      console.log(`Streaming file to Deepgram, content-type: ${audioContentType}`);

      response = await fetch(deepgramUrl, {
        method: "POST",
        headers: {
          "Authorization": `Token ${DEEPGRAM_API_KEY}`,
          "Content-Type": audioContentType,
        },
        body: capStream(audioResponse.body, MAX_FETCH_BYTES),
        signal: controller.signal,
      });
    } else {
      // FormData-based input: buffer and forward bytes (small audio files only)
      // Keyterm prompting is not supported in form-data mode (no JSON body to read terms from).
      const formData = await req.formData();
      // No JSON body in this mode, so the language rides as a form field.
      const deepgramUrl =
        `https://api.deepgram.com/v1/listen?${paramsFor(language(formData.get("language")))}`;
      const audioFile = (formData.get("audio") || formData.get("file")) as File;

      if (!audioFile) {
        return new Response(
          JSON.stringify({ error: "No audio file provided" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      if (audioFile.size > MAX_FETCH_BYTES) {
        return new Response(
          JSON.stringify({ error: "Audio file is too large" }),
          { status: 413, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const audioMimeType = audioFile.type || "audio/mpeg";
      const audioBytes = await audioFile.arrayBuffer();
      const fileSizeMB = (audioBytes.byteLength / (1024 * 1024)).toFixed(2);
      console.log(`Processing file: ${audioFile.name}, size: ${fileSizeMB} MB, type: ${audioMimeType}`);

      response = await fetch(deepgramUrl, {
        method: "POST",
        headers: {
          "Authorization": `Token ${DEEPGRAM_API_KEY}`,
          "Content-Type": audioMimeType,
        },
        body: audioBytes,
        signal: controller.signal,
      });
    }

    clearTimeout(timeoutId);
    const elapsedSec = ((Date.now() - startTime) / 1000).toFixed(1);
    console.log(`Deepgram responded in ${elapsedSec}s with status ${response.status}`);

    if (!response.ok) {
      const errorText = await response.text();
      console.error(`Deepgram API error: ${response.status} - ${errorText}`);
      if (response.status === 429) {
        return new Response(
          JSON.stringify({ error: "Transcription rate limited — please try again shortly" }),
          { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      if (response.status === 413) {
        return new Response(
          JSON.stringify({ error: "Audio file is too large" }),
          { status: 413, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({ error: "Transcription failed" }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const deepgramResult = await response.json();

    // Normalize Deepgram response to the shared transcription format:
    // { text: string, words: Array<{ text, start, end, speaker? }> }
    const alternative = deepgramResult?.results?.channels?.[0]?.alternatives?.[0];
    const text: string = alternative?.transcript ?? "";
    // deno-lint-ignore no-explicit-any
    const rawWords: any[] = alternative?.words ?? [];

    const words = rawWords.map((w) => ({
      text: w.punctuated_word ?? w.word ?? "",
      start: w.start as number,
      end: w.end as number,
      // Deepgram returns speaker as an integer; convert to "speaker_N" string
      speaker: w.speaker !== undefined ? `speaker_${w.speaker}` : undefined,
    }));

    console.log(`Transcription completed: ${text.length} chars, ${words.length} words`);

    return new Response(JSON.stringify({ text, words }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Transcription error:", error);
    let errorMessage = "Unknown error";
    if (error instanceof Error) {
      if (error.name === "AbortError") {
        errorMessage = "Request timed out - audio file may be too long. Try a shorter clip.";
      } else {
        errorMessage = error.message;
      }
    }
    return new Response(
      JSON.stringify({ error: errorMessage }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});

/**
 * No Deepgram key: same request shapes in, same `{ text, words }` shape out,
 * transcribed by Gemini. Word timings are estimated from Gemini's segment
 * timings, so they are approximate; no speaker labels.
 */
async function transcribeWithGemini(
  req: Request,
  language: (raw: unknown) => "en" | "ar",
  corsHeaders: Record<string, string>,
): Promise<Response> {
  const reply = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  let bytes: ArrayBuffer;
  let mimeType: string;
  let lang: "en" | "ar";
  const contentType = req.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    const body = await req.json();
    if (!body?.audioUrl || typeof body.audioUrl !== "string") {
      return reply({ error: "audioUrl is required for JSON requests" }, 400);
    }
    try {
      assertOwnStorageUrl(body.audioUrl);
    } catch {
      return reply({ error: "audioUrl must point to this app's storage" }, 400);
    }
    let audioResponse: Response;
    let capped: Uint8Array;
    try {
      ({ response: audioResponse } = await safeFetch(body.audioUrl));
      if (!audioResponse.ok) {
        return reply({ error: "Failed to fetch audio" }, 502);
      }
      capped = await readBodyCapped(audioResponse, MAX_FETCH_BYTES);
    } catch (e) {
      if (e instanceof ResponseTooLargeError) {
        return reply({ error: "Audio file is too large" }, 413);
      }
      console.error("deepgram-transcribe (gemini): audio fetch failed:", e instanceof BlockedUrlError ? e.message : e);
      return reply({ error: "Failed to fetch audio" }, 502);
    }
    bytes = capped.buffer.slice(capped.byteOffset, capped.byteOffset + capped.byteLength) as ArrayBuffer;
    mimeType = audioResponse.headers.get("content-type") || "audio/mpeg";
    lang = language(body?.language);
  } else {
    const formData = await req.formData();
    const audioFile = (formData.get("audio") || formData.get("file")) as File | null;
    if (!audioFile) return reply({ error: "No audio file provided" }, 400);
    if (audioFile.size > MAX_FETCH_BYTES) return reply({ error: "Audio file is too large" }, 413);
    bytes = await audioFile.arrayBuffer();
    mimeType = audioFile.type || "audio/mpeg";
    lang = language(formData.get("language"));
  }

  console.log(`Transcribing with Gemini (no DEEPGRAM_API_KEY): ${(bytes.byteLength / 1048576).toFixed(2)} MB, ${mimeType}, ${lang}`);
  const result = await geminiTranscribe(bytes, mimeType, lang);
  const words = estimateWords(result.segments);
  console.log(`Gemini transcription completed: ${result.text.length} chars, ${result.segments.length} segments`);
  return reply({ text: result.text, words, engine: "gemini" });
}
