import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { MODEL_IDS } from "../_shared/modelRegistry.ts";
import { chatTarget, missingAiKeyError } from "../_shared/aiGateway.ts";


serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { arabic, english, transliteration, dialect = "Gulf", kind = "word" } =
      await req.json();

    if (!arabic || !english) {
      return new Response(
        JSON.stringify({ error: "arabic and english are required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const ai = chatTarget(MODEL_IDS.GEMINI_FAST);
    if (ai.missingKey) {
      return new Response(
        JSON.stringify({ error: missingAiKeyError(MODEL_IDS.GEMINI_FAST) }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const systemPrompt = `You are a memory coach helping an Arabic speaker memorize an English ${kind} they keep forgetting.

Produce ONE short mnemonic in ${dialect} Arabic (max 2 sentences, ~35 words) that uses a sound-alike / vivid image / story link technique to tie how the English ${kind} sounds to its Arabic meaning.

Rules:
- Anchor on the SOUND of the English ${kind}, not its spelling — suggest a familiar ${dialect} Arabic sound-alike for the English pronunciation
- Paint a vivid, slightly absurd image — absurd images stick
- The image must clearly connect the English sound to the Arabic meaning
- Write in natural ${dialect} Arabic (you may include the English ${kind} in Latin letters when showing the link). Do NOT add headers, labels, bullets, quotes, or prefixes
- Output the mnemonic sentence(s) and nothing else`;

    const userPrompt = `English ${kind}: ${english}
Arabic meaning (${dialect}): ${arabic}${transliteration ? `\nPronounced roughly: ${transliteration}` : ""}

Write the mnemonic in ${dialect} Arabic.`;

    const resp = await fetch(ai.url, {
      method: "POST",
      headers: ai.headers,
      body: JSON.stringify({
        model: ai.model,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }),
    });

    if (!resp.ok) {
      const status = resp.status;
      if (status === 429 || status === 402) {
        return new Response(
          JSON.stringify({
            error: status === 429 ? "Rate limited, try again later" : "AI credits exhausted",
          }),
          { status, headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }
      const errText = await resp.text();
      console.error("Mnemonic gen error:", status, errText);
      return new Response(
        JSON.stringify({ error: "Failed to generate mnemonic" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const data = await resp.json();
    const mnemonic = (data.choices?.[0]?.message?.content ?? "").trim();

    if (!mnemonic) {
      return new Response(
        JSON.stringify({ error: "Empty mnemonic" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    return new Response(
      JSON.stringify({ mnemonic }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (e) {
    console.error("generate-mnemonic error:", e);
    return new Response(
      JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
