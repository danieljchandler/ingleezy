import { describe, expect, it } from "vitest";
import { checkScene } from "../../supabase/functions/_shared/assistantActionsCore";
import { isSceneLine, learnerTurns, sceneKickoff, scenePresets, type SceneRun } from "./roleplayScenes";

describe("role-play scenes", () => {
  it("offers only scenes the server accepts as they are", () => {
    for (const level of ["A1", "B2"]) {
      const presets = scenePresets(level);
      expect(new Set(presets.map((p) => p.key)).size).toBe(presets.length);
      for (const { key, scene } of presets) expect(checkScene(scene), `${level} ${key}`).toEqual(scene);
    }
  });

  it("gives a beginner the smaller goal", () => {
    const goal = (level: string) => scenePresets(level)[0].scene.goal;
    expect(goal("A2")).toBe(goal("a1"));
    expect(goal("A2")).not.toBe(goal("B1"));
  });

  it("knows which messages belong to it", () => {
    const run: SceneRun = { id: 1, scene: scenePresets("A1")[0].scene, start: 2 };
    // The opening line is the learner asking for the scene, not a line in it.
    expect([1, 2, 3, 9].map((i) => isSceneLine(run, i))).toEqual([false, false, true, true]);
    expect([3, 5].map((i) => isSceneLine({ ...run, end: 5 }, i))).toEqual([true, false]);
  });

  it("does not count the opening line as the learner speaking", () => {
    const kickoff = { role: "user" as const, content: sceneKickoff(scenePresets("A1")[0].scene) };
    expect(learnerTurns([kickoff, { role: "assistant", content: "Hi!" }])).toBe(0);
    expect(learnerTurns([kickoff, { role: "assistant", content: "Hi!" }, { role: "user", content: "A tea." }])).toBe(1);
    expect(learnerTurns([])).toBe(0);
  });
});
