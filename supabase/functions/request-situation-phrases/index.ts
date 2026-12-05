/**
 * request-situation-phrases
 *
 * User-facing. Given a free-form situation/context the learner needs phrases
 * for (described in Arabic or English), generate 5-8 natural ENGLISH phrases
 * via Lovable AI — each with a dialect-Arabic gloss, a phonetic_ar rendering,
 * and a word-for-word Arabic gloss in English order. Returns the phrases for
 * the client to display + selectively save into user_phrases.
 *
 * Body: { situation: string, dialect: string, count?: number }
 */
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { DIALECTS, clampInt, clampText, oneOf } from "../_shared/inputLimits.ts";
import { enforceDailyCap } from "../_shared/usageCap.ts";
import { MODEL_IDS } from "../_shared/modelRegistry.ts";
import { chatTarget } from "../_shared/aiGateway.ts";


// Guards the SCAFFOLD: every Arabic gloss must be the learner's own dialect.
const DIALECT_RULES: Record<string, string> = {
  Gulf: "All Arabic glosses must be authentic Gulf (Khaliji) Arabic only. Forbid MSA / Egyptian / Levantine / Yemeni. Use شلونك، وين، هالحين، يبي.",
  Egyptian: "All Arabic glosses must be authentic Egyptian Arabic only. Forbid MSA / Gulf / Levantine / Yemeni. Use إزيك، فين، دلوقتي، عايز.",
  Yemeni: "All Arabic glosses must be authentic Yemeni Arabic only. Forbid MSA / Gulf / Egyptian / Levantine. Use كيفك، وين، ذحين، بغيت.",
};

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const body = await req.json();
    const situation = clampText(body?.situation, 400);
    const dialect = oneOf(body?.dialect, DIALECTS, "Gulf");
    if (situation.trim().length < 3) {
      return new Response(JSON.stringify({ error: "situation required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const cap = await enforceDailyCap(req, "situation-phrases", 20, corsHeaders, { standard: 60, allin: 120 });
    if (cap.limited) return cap.response;

    const ai = chatTarget(MODEL_IDS.GEMINI_FAST);
    if (!ai.apiKey) {
      return new Response(JSON.stringify({ error: "config_missing" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const n = clampInt(body?.count, 3, 10, 6);
    const sys = `You generate natural situational ENGLISH phrases for Arabic-speaking English learners. The learner may describe the situation in Arabic or English.
${DIALECT_RULES[dialect] ?? DIALECT_RULES.Gulf}
Rules:
- Generate ${n} REAL English phrases a native speaker would actually say in the described situation. Contemporary spoken English — contractions welcome; textbook stiffness is a defect.
- Mix difficulty A1-B2; mix formality where appropriate.
- phrase_arabic: an accurate dialect-Arabic gloss of the English phrase.
- transliteration: the ENGLISH pronounced in Arabic letters (e.g. "ثانك يو" for "thank you"), readable aloud immediately.
- Also include a "literal" word-for-word ARABIC gloss preserving the ENGLISH word order (may sound stiff; shows how the English is built).
- notes: a short usage note in the learner's dialect Arabic ONLY if register/context matters; otherwise leave empty.
- NEVER invent unnatural phrases.`;

    const resp = await fetch(ai.url, {
      method: "POST",
      headers: ai.headers,
      body: JSON.stringify({
        model: ai.model,
        messages: [
          { role: "system", content: sys },
          { role: "user", content: `Dialect: ${dialect}\nSituation: ${situation.trim()}\nGenerate ${n} phrases.` },
        ],
        tools: [{
          type: "function",
          function: {
            name: "emit_phrases",
            description: "Return situational phrases.",
            parameters: {
              type: "object",
              properties: {
                phrases: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      phrase_english: { type: "string", description: "The English phrase." },
                      phrase_arabic: { type: "string", description: "Its dialect-Arabic gloss." },
                      literal: { type: "string", description: "Word-for-word Arabic gloss preserving ENGLISH word order." },
                      transliteration: { type: "string", description: "The English pronounced in Arabic letters (phonetic_ar)." },
                      notes: { type: "string", description: "Usage note in the learner's dialect Arabic." },
                    },
                    required: ["phrase_english", "phrase_arabic", "transliteration"],
                  },
                },
              },
              required: ["phrases"],
            },
          },
        }],
        tool_choice: { type: "function", function: { name: "emit_phrases" } },
      }),
      signal: AbortSignal.timeout(60_000),
    });

    if (resp.status === 429) {
      return new Response(JSON.stringify({ error: "rate_limit", message: "Too many requests, try again shortly." }), {
        status: 429,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (resp.status === 402) {
      return new Response(JSON.stringify({ error: "credits_exhausted", message: "AI credits exhausted." }), {
        status: 402,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (!resp.ok) {
      const t = await resp.text();
      throw new Error(`AI ${resp.status}: ${t.slice(0, 200)}`);
    }

    const data = await resp.json();
    const args = data?.choices?.[0]?.message?.tool_calls?.[0]?.function?.arguments;
    if (!args) throw new Error("no tool_call returned");
    const parsed = JSON.parse(args);
    const phrases = (parsed.phrases ?? []).map((p: any) => ({
      phrase_arabic: String(p.phrase_arabic ?? "").trim(),
      phrase_english: String(p.phrase_english ?? "").trim(),
      literal: String(p.literal ?? "").trim(),
      transliteration: String(p.transliteration ?? "").trim(),
      notes: p.notes ? String(p.notes).trim() : "",
    })).filter((p: any) => p.phrase_arabic && p.phrase_english);

    return new Response(JSON.stringify({ phrases, dialect, situation }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("request-situation-phrases error:", msg);
    return new Response(JSON.stringify({ error: msg }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
