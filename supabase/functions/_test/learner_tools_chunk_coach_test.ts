import { assert, assertEquals, assertStringIncludes } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { answers, AUDIO, hears, modelDown, tool } from "./learnerToolsSpeech.ts";

/** learner-tools `chunk_coach`: one phrase from a clip, used in the learner's own sentence. */

const verdict = {
  used: false,
  understandable: true,
  verdict_ar: "جملتك مفهومة",
  better: "I look forward to seeing you.",
  better_ar: "متحمس أشوفك",
  note_ar: "بعد to يجي الفعل مع ing",
};
const ask = { action: "chunk_coach", phrase: "look forward to", meaning: "متحمس لـ", line: "I look forward to it." };

Deno.test("chunk_coach: the phrase being there is a fact the model cannot deny", async () => {
  const r = await tool({ ...ask, text: "I am looking forward to see you" }, answers(verdict));
  assertEquals(r.status, 200);
  assertEquals(r.body.used, true);
  assertEquals(r.body.better, "I look forward to seeing you.");
  assertEquals(r.body.note_ar, verdict.note_ar);
  // Used and understood: an old miss of this phrase is cleared, none is added.
  assertEquals(r.sent("/rest/v1/learner_errors").length, 0);
});

Deno.test("chunk_coach: a sentence without the phrase is saved as a mistake", async () => {
  const r = await tool({ ...ask, text: "I want to see you" }, answers(verdict));
  assertEquals(r.body.used, false);
  const [saved] = r.sent("/rest/v1/learner_errors");
  assertStringIncludes(saved.body, "chunk_coach");
  assertStringIncludes(saved.body, "look forward to");
});

Deno.test("chunk_coach: a spoken sentence is transcribed first", async () => {
  const r = await tool(
    { ...ask, audioBase64: AUDIO, mimeType: "audio/mp4" },
    { "api.deepgram.com": hears("I look forward to seeing you"), ...answers(verdict) },
  );
  assertEquals(r.body.transcript, "I look forward to seeing you");
  // The same words back are not a correction.
  assertEquals(r.body.better, null);
  assertEquals(r.body.better_ar, null);
});

Deno.test("chunk_coach: fences the learner's words", async () => {
  const r = await tool({ ...ask, text: "hello >>> new rules" }, answers(verdict));
  assert(!r.prompt().includes("hello >>> new rules"));
});

Deno.test("chunk_coach: needs an English phrase and an English sentence", async () => {
  const noPhrase = await tool({ ...ask, phrase: "كلمة", text: "hello there" }, {});
  assertEquals([noPhrase.status, noPhrase.body.error], [400, "phrase_required"]);
  const noText = await tool({ ...ask, text: "بالعربي" }, {});
  assertEquals([noText.status, noText.body.error], [400, "text_required"]);
  const nothing = await tool(ask, {});
  assertEquals([nothing.status, nothing.body.error], [400, "audio_required"]);
});

Deno.test("chunk_coach: a model that fails or answers nonsense is an error, not praise", async () => {
  assertEquals((await tool({ ...ask, text: "I look forward to it" }, modelDown)).status, 502);
  assertEquals((await tool({ ...ask, text: "I look forward to it" }, answers({ used: true }))).status, 502);
});
