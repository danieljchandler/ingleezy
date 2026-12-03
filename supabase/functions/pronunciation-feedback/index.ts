import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { InputTooLargeError, boundedText, clampArray, clampText, inputTooLargeResponse } from "../_shared/inputLimits.ts";
import { logEdgeError } from "../_shared/logError.ts";
import { enforceDailyCap } from "../_shared/usageCap.ts";
import { MODEL_IDS } from "../_shared/modelRegistry.ts";
import { chatTarget, missingAiKeyError } from "../_shared/aiGateway.ts";

/** Shapes the client posts; every field is treated as untrusted and clamped. */
interface WordDiff { status?: unknown; ref?: unknown; said?: unknown }
interface ScoredPhoneme { phoneme?: unknown; accuracy?: unknown }
interface ScoredWord { word?: unknown; accuracy?: unknown; errorType?: unknown; phonemes?: unknown }

/**
 * The learner's L1, from either an Azure locale code or the canonical dialect
 * key. Either way it names the language they speak natively, never the one
 * they are studying.
 */
function l1Label(dialect: unknown): string {
  const d = String(dialect ?? "");
  if (d === "ar-EG" || d === "Egyptian") return "Egyptian Arabic";
  if (d === "ar-YE" || d === "Yemeni") return "Yemeni Arabic";
  return "Gulf Arabic";
}

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  // Free-tier daily cap (anonymous → 401, paid/admin unlimited).
  const cap = await enforceDailyCap(req, "pronunciation-feedback", 60, corsHeaders, { standard: 180, allin: 360 });
  if (cap.limited) return cap.response;

  try {
    const payload = await req.json();
    const { mode } = payload;

    const ai = chatTarget(MODEL_IDS.GEMINI_FAST);
    if (ai.missingKey) {
      throw new Error(missingAiKeyError(MODEL_IDS.GEMINI_FAST)!);
    }

    // ── Shadow mode: coach on the gap between what the learner said and the
    //    exact words the native speaker said in this clip. ──────────────────
    let prompt: string;
    if (mode === "shadow") {
      const { closeness, locale, dialect: shadowDialect } = payload;
      // A clip's reference line is short; refuse rather than score against a cut-off one.
      const referenceText = boundedText(payload.referenceText, "referenceText", 1000);
      const recognizedText = clampText(payload.recognizedText, 1000);
      const wordDiffs = clampArray<WordDiff>(payload.wordDiffs, 100);
      if (!referenceText) {
        return new Response(JSON.stringify({ error: "referenceText is required" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const diffSummary = wordDiffs
        .map((raw: WordDiff) => {
          const d = { status: raw?.status, ref: clampText(raw?.ref, 60), said: clampText(raw?.said, 60) };
          if (d.status === "match") return null;
          if (d.status === "missing") return `missed "${d.ref}"`;
          if (d.status === "extra") return `added "${d.said}"`;
          if (d.status === "sub") return `said "${d.said}" instead of "${d.ref}"`;
          return null;
        })
        .filter(Boolean)
        .join("; ");

      // Which language was actually spoken decides the coaching, and the clip
      // knows: `useShadowQueue` sends "en-US" for a native English line and an
      // Arabic locale for a Hakiya-bridged one. Coaching an English take on
      // "the Arabic sounds you missed" is not a wording slip — it sends the
      // learner after a problem that is not in the recording.
      const shadowingEnglish = !String(locale ?? "en-US").toLowerCase().startsWith("ar");
      const l1 = l1Label(shadowDialect);

      prompt = shadowingEnglish
        ? `You are a friendly ENGLISH pronunciation coach for a native ${l1} speaker. A learner is SHADOWING (repeating after) a native English clip.

The native speaker said: "${referenceText}"
The learner said (as heard by speech recognition): "${recognizedText || "(nothing recognised)"}"
Closeness to the native clip: ${Math.round(closeness ?? 0)}/100.
${diffSummary ? `Differences from the clip: ${diffSummary}.` : "The words matched the clip closely."}

Give exactly 2-3 short, actionable tips (one sentence each) to help them match the native clip more closely. Reference the specific ENGLISH words and sounds they missed or changed. Watch for the ones that trip Arabic speakers — /p/ said as /b/, /v/ said as /f/, collapsed vowel pairs (ship/sheep, pen/pan), vowels inserted into consonant clusters ("isport" for "sport"), and dropped final consonants — and name the fix when the diff points at one. Be encouraging but specific. If they matched well, give tips on rhythm, linking and stress. Do not repeat the score.`
        : `You are a friendly ${l1} pronunciation coach. A learner is SHADOWING (repeating after) a native speaker clip in that dialect.

The native speaker said: "${referenceText}"
The learner said (as heard by speech recognition): "${recognizedText || "(nothing recognised)"}"
Closeness to the native clip: ${Math.round(closeness ?? 0)}/100.
${diffSummary ? `Differences from the clip: ${diffSummary}.` : "The words matched the clip closely."}

Give exactly 2-3 short, actionable tips (one sentence each) to help them match the native clip more closely. Reference the specific Arabic words/sounds they missed or changed. Be encouraging but specific. If they matched well, give tips on rhythm/intonation. Do not repeat the score.`;
    } else {
      // ── Legacy Azure-scores mode (unchanged). ──────────────────────────────
      const { scores, dialect } = payload;
      const word_arabic = clampText(payload.word_arabic, 300);
      const word_english = clampText(payload.word_english, 200);

      if (!scores) {
        return new Response(JSON.stringify({ error: "scores is required" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const isSingleWord = (word_arabic || "").trim().split(/\s+/).length === 1;

    // Build a concise summary of the scores for the prompt
    const wordBreakdown = clampArray<ScoredWord>(scores.words, 60)
      .map((w: ScoredWord) => {
        const phonemeDetail = clampArray<ScoredPhoneme>(w.phonemes, 40)
          .filter((p: ScoredPhoneme) => Number(p.accuracy) < 70)
          .map((p: ScoredPhoneme) => `${clampText(p.phoneme, 20)}(${Math.round(Number(p.accuracy))})`)
          .join(", ");
        return `"${clampText(w.word, 60)}" accuracy=${Math.round(Number(w.accuracy))} error=${clampText(w.errorType, 30)}${phonemeDetail ? ` weak_phonemes=[${phonemeDetail}]` : ""}`;
      })
      .join("\n");

    prompt = `You are a friendly ENGLISH pronunciation coach for a native ${l1Label(dialect)} speaker.

A learner just attempted to pronounce: "${word_english || word_arabic}"${word_arabic && word_english ? ` (meaning: "${word_arabic}")` : ""}.

Here are their Azure Speech Assessment scores:
- Overall: ${Math.round(scores.overall)}/100
- Accuracy: ${Math.round(scores.accuracy)}/100
- Fluency: ${Math.round(scores.fluency)}/100
- Completeness: ${Math.round(scores.completeness)}/100
- Recognized text: "${clampText(scores.recognizedText, 500)}"

Per-word breakdown:
${wordBreakdown || "N/A"}

${isSingleWord
  ? "This is a single word. Focus on phoneme-level feedback."
  : "This is a phrase. Include word-level and fluency feedback."}

Watch specifically for the sounds that trip Arabic speakers — /p/ said as /b/, /v/ said as /f/, collapsed vowel pairs (ship/sheep, pen/pan), vowels inserted into consonant clusters ("isport" for "sport"), and dropped final consonants — and name the fix when the scores point at one of them.

Give exactly 2-3 short, actionable tips (one sentence each) to improve their pronunciation. Be encouraging but specific. Reference the actual English words/sounds. Do not repeat the scores.`;
    }

    const response = await fetch(ai.url, {
      method: "POST",
      headers: ai.headers,
      body: JSON.stringify({
        model: ai.model,
        messages: [
          { role: "system", content: "You are a concise pronunciation coach. Return ONLY a JSON array of tip strings, no markdown, no explanation." },
          { role: "user", content: prompt },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "return_tips",
              description: "Return pronunciation coaching tips",
              parameters: {
                type: "object",
                properties: {
                  tips: {
                    type: "array",
                    items: { type: "string" },
                    description: "2-3 short actionable pronunciation tips",
                  },
                },
                required: ["tips"],
                additionalProperties: false,
              },
            },
          },
        ],
        tool_choice: { type: "function", function: { name: "return_tips" } },
      }),
    });

    if (!response.ok) {
      if (response.status === 429) {
        return new Response(JSON.stringify({ error: "Rate limited, try again later" }), {
          status: 429,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (response.status === 402) {
        return new Response(JSON.stringify({ error: "Payment required" }), {
          status: 402,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const text = await response.text();
      console.error("AI gateway error:", response.status, text);
      return new Response(JSON.stringify({ error: "AI gateway error" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const aiData = await response.json();
    const toolCall = aiData.choices?.[0]?.message?.tool_calls?.[0];
    let tips: string[] = [];

    if (toolCall?.function?.arguments) {
      try {
        const parsed = JSON.parse(toolCall.function.arguments);
        tips = parsed.tips || [];
      } catch {
        console.error("Failed to parse tool call arguments");
      }
    }

    return new Response(JSON.stringify({ tips }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    if (e instanceof InputTooLargeError) return inputTooLargeResponse(e, corsHeaders);
    console.error("pronunciation-feedback error:", e);
    await logEdgeError("pronunciation-feedback", e);
    return new Response(
      JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
