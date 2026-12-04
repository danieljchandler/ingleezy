import { describe, expect, it } from "vitest";
import {
  LIGHTNING_MS,
  addLightningWord,
  answerLightning,
  canOfferLightning,
  currentLightningId,
  expireLightning,
  lightningFormat,
  lightningOver,
  lightningRemainingMs,
  lightningResult,
  lightningWordFor,
  nextLightning,
  startLightning,
} from "./quizLightningRound";

describe("quizLightningRound", () => {
  it("selects eligible step 1..4 right answers and strips blob audio", () => {
    expect(lightningFormat({ correct: true, step: 1, format: "cloze-hint" }, false)).toBe("cloze");
    expect(lightningFormat({ correct: true, step: 4, format: "listen" }, false)).toBe("meaning");
    expect(lightningFormat({ correct: true, step: 4, format: "listen" }, true)).toBe("listen");
    expect(lightningFormat({ correct: true, step: 5, format: "word-choice" }, true)).toBeNull();
    expect(lightningFormat({ correct: false, step: 2, format: "cloze" }, true)).toBeNull();

    const w = lightningWordFor(
      { correct: true, step: 4, format: "listen" },
      { id: "1", audioUrl: "blob:temp" },
    );
    expect(w?.format).toBe("meaning");
    expect(w?.item.audioUrl).toBeNull();

    const list = addLightningWord(addLightningWord([], w!), w!);
    expect(list).toHaveLength(1);
    expect(canOfferLightning(["a", "b", "c"])).toBe(true);
    expect(canOfferLightning(["a", "b"])).toBe(false);
  });

  it("advances through words and finishes cleanly on last word or timeout", () => {
    let s = startLightning(["a", "b"], "seed", 1000);
    expect(currentLightningId(s)).toBeTruthy();
    s = answerLightning(s, true, 5000);
    expect(s.revealing).toBe(true);
    s = nextLightning(s, 5500);
    expect(s.index).toBe(1);
    s = answerLightning(s, false, 9000);
    s = nextLightning(s, 10000);
    expect(lightningOver(s)).toBe(true);
    expect(lightningResult(s)).toEqual({
      right: 1,
      answered: 2,
      total: 2,
      seconds: 8,
      cleared: true,
    });

    const timedOut = expireLightning(startLightning(["a", "b"], "seed", 1000), 1000 + LIGHTNING_MS);
    expect(lightningRemainingMs(timedOut, 999999)).toBe(0);
    expect(lightningResult(timedOut)?.cleared).toBe(false);
  });
});
