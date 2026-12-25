import { assert, assertEquals, assertStringIncludes } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { callTool, modelCalls, modelSays } from "./learnerToolsKit.ts";
import { chatCompletion, json, type UpstreamHandler } from "./upstreams.ts";

/** `camera_words`: staff only, and the photo goes to the model and nowhere else. */

const admin: Record<string, UpstreamHandler> = { "/rest/v1/user_roles": () => json([{ role: "admin" }]) };
const PHOTO = "/9j/4AAQSkZJRgABAQAAAQABAAD";
const cup = { english: "cup", arabic: "كوب", box_2d: [0, 0, 500, 500] };

Deno.test("camera_words names what is in the photo", async () => {
  const result = await callTool({ action: "camera_words", dialect: "Gulf", image: PHOTO }, { ...admin, ...modelSays({ objects: [cup] }) });
  assertEquals(result.status, 200);
  assertEquals(result.body.items, [{ english: "cup", arabic: "كوب", box: { x: 0, y: 0, w: 0.5, h: 0.5 } }]);

  const holders = result.calls.filter((c) => (c.body ?? "").includes(PHOTO));
  assertEquals(holders.length, 1, "the photo left the function more than once");
  assertEquals(holders[0], modelCalls(result)[0]);
  assertStringIncludes(holders[0].body!, `data:image/jpeg;base64,${PHOTO}`);
  assertEquals(result.sent("/storage/v1/").length, 0);
});

Deno.test("camera_words is closed to learners", async () => {
  const result = await callTool({ action: "camera_words", image: PHOTO }, modelSays({ objects: [cup] }));
  assertEquals(result.status, 403);
  assertEquals(modelCalls(result).length, 0);
});

Deno.test("camera_words refuses what is not a photo before asking a model", async () => {
  for (const [image, status] of [["iVBORw0KGgo=", 400], [undefined, 400], [`/9j/${"A".repeat(3_000_000)}`, 413]] as const) {
    const result = await callTool({ action: "camera_words", image }, { ...admin, ...modelSays({ objects: [cup] }) });
    assertEquals(result.status, status);
    assertEquals(modelCalls(result).length, 0);
    assert(typeof result.body.message === "string");
  }
});

Deno.test("camera_words tells an empty photo from a failed one", async () => {
  const empty = await callTool({ action: "camera_words", image: PHOTO }, { ...admin, ...modelSays({ objects: [] }) });
  assertEquals([empty.status, empty.body.items], [200, []]);
  const failed = await callTool(
    { action: "camera_words", image: PHOTO },
    { ...admin, "ai.gateway.lovable.dev": () => chatCompletion("", { nothing: 1 }), "openrouter.ai": () => chatCompletion("", { nothing: 1 }) },
  );
  assertEquals(failed.status, 502);
});
