import { assert, assertEquals, assertStringIncludes } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { callTool, modelCalls, modelSays, USER } from "./learnerToolsKit.ts";
import { json, type UpstreamHandler } from "./upstreams.ts";

/** `mnemonic_image`: an idea, then its picture, kept on a card that belongs to the caller. */

const ID = "22222222-2222-4222-8222-222222222222";
const PNG = btoa("not really a picture");
const idea = { suitable: true, idea_ar: "كلمة cat تشبه «كتّ»", scene_en: "A cat pours sand on a rug" };

const drawing: Record<string, UpstreamHandler> = {
  "ai.gateway.lovable.dev/v1/images": () => json({ data: [{ b64_json: PNG }] }),
};
const storage: Record<string, UpstreamHandler> = { "/storage/v1/object": () => json({ Key: "ok" }) };

const table = (name: string, row: unknown): Record<string, UpstreamHandler> => ({
  [`/rest/v1/${name}`]: (req) => (req.method === "PATCH" ? json([{ user_id: USER }]) : json(row)),
});

const run = (body: Record<string, unknown>, routes: Record<string, UpstreamHandler>) =>
  callTool({ action: "mnemonic_image", dialect: "Gulf", ...body }, { ...modelSays(idea), ...drawing, ...storage, ...routes });

Deno.test("mnemonic_image draws the idea and keeps it on the caller's card", async () => {
  for (const deck of ["user_vocabulary", "user_phrases"]) {
    const result = await run({ deck, id: ID, idea: "قطة" }, table(deck, { english: "cat", arabic: "قطة", mnemonic_image_url: null }));
    assertEquals(result.status, 200);
    assertEquals(result.body.idea, idea.idea_ar);
    assertStringIncludes(String(result.body.image_url), `/flashcard-images/mnemonic/${USER}/`);

    const [read] = result.sent(`/rest/v1/${deck}`, "GET");
    assertStringIncludes(read.url, `user_id=eq.${USER}`);
    const [save] = result.sent(`/rest/v1/${deck}`, "PATCH");
    assertStringIncludes(save.url, `id=eq.${ID}`);
    assertStringIncludes(save.url, `user_id=eq.${USER}`);
    assertEquals(JSON.parse(save.body!), { mnemonic_image_url: result.body.image_url });

    const image = result.sent("/v1/images")[0].body!;
    assertStringIncludes(image, idea.scene_en);
    assertStringIncludes(image, "No text");
    assertStringIncludes(image, "modestly dressed");
  }
});

Deno.test("mnemonic_image reads a course word through the learner's review of it", async () => {
  const result = await run({ deck: "word_reviews", id: ID }, {
    ...table("word_reviews", { mnemonic_image_url: null }),
    ...table("vocabulary_words", { word_english: "cat", word_arabic: "قطة" }),
  });
  assertEquals(result.status, 200);
  assertStringIncludes(result.sent("/rest/v1/word_reviews", "PATCH")[0].url, `word_id=eq.${ID}`);
});

Deno.test("mnemonic_image draws nothing for a card that is not the caller's, or not a card", async () => {
  const other = await run({ deck: "user_vocabulary", id: ID }, table("user_vocabulary", null));
  assertEquals(other.status, 404);
  assertEquals(modelCalls(other).length, 0);
  for (const body of [{ deck: "profiles", id: ID }, { deck: "user_vocabulary", id: "1 or 1=1" }, {}]) {
    const refused = await run(body, {});
    assertEquals(refused.status, 400);
    assertEquals(modelCalls(refused).length, 0);
  }
});

Deno.test("mnemonic_image refuses an unsuitable idea before drawing it", async () => {
  const result = await run(
    { deck: "user_vocabulary", id: ID, idea: "..." },
    { ...table("user_vocabulary", { english: "cat", arabic: "قطة", mnemonic_image_url: null }), ...modelSays({ ...idea, suitable: false }), ...drawing },
  );
  assertEquals(result.status, 422);
  assertEquals(result.sent("/v1/images").length, 0);
});

Deno.test("mnemonic_image replaces its own old picture and no one else's file", async () => {
  const at = (path: string) => `https://e2e.supabase.co/storage/v1/object/public/flashcard-images/${path}`;
  const removed = async (previous: string) => {
    const result = await run({ deck: "user_vocabulary", id: ID }, table("user_vocabulary", { english: "cat", arabic: "قطة", mnemonic_image_url: at(previous) }));
    assertEquals(result.status, 200);
    return result.sent("/storage/v1/object", "DELETE").map((c) => JSON.parse(c.body!).prefixes[0]);
  };
  assertEquals(await removed(`mnemonic/${USER}/old.png`), [`mnemonic/${USER}/old.png`]);
  assertEquals(await removed("mnemonic/someone-else/old.png"), []);
});

Deno.test("mnemonic_image leaves no stray file when the card cannot be saved", async () => {
  const result = await run({ deck: "user_vocabulary", id: ID }, {
    "/rest/v1/user_vocabulary": (req) =>
      req.method === "PATCH" ? json({ message: "no" }, 500) : json({ english: "cat", arabic: "قطة", mnemonic_image_url: null }),
  });
  assertEquals(result.status, 502);
  assert(result.sent("/storage/v1/object", "DELETE").length === 1);
});
