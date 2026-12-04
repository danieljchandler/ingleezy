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
    expect(currentLightningId(timedOut)).toBeNull();
    expect(lightningResult(startLightning(["a", "b"], "seed", 1000))).toBeNull();

    // Additional format/state edge branches
    expect(lightningFormat({ correct: true, step: 2, format: "cloze" }, false)).toBe("cloze");
    expect(lightningFormat({ correct: true, step: 3, format: "picture-choice" }, false)).toBe("meaning");
    expect(lightningFormat({ correct: true, step: 2, format: "speak" }, true)).toBeNull();

    const stored = lightningWordFor({ correct: true, step: 4, format: "listen" }, { id: "2", audioUrl: "https://cdn/2.mp3" });
    expect(stored?.format).toBe("listen");
    expect(addLightningWord([{ id: "1", format: "meaning", item: { id: "1", audioUrl: null as string | null } }], stored!)).toHaveLength(2);

    const empty = startLightning([], "seed", 1000);
    expect(empty.endedAt).toBe(1000);
    const firstOrder = startLightning(["x", "y", "z"], "seed", 1000).order;
    const rotated = startLightning(["x", "y", "z"], "seed", 1000, firstOrder);
    expect(rotated.order).not.toEqual(firstOrder);

    // No-op guards & mid-reveal expiry
    const active = startLightning(["a", "b"], "seed", 1000);
    expect(nextLightning(active, 2000)).toEqual(active);
    const revealing = answerLightning(active, true, 2000);
    expect(answerLightning(revealing, true, 2500)).toEqual(revealing);
    const expiredMidReveal = nextLightning(revealing, 1000 + LIGHTNING_MS + 10);
    expect(expiredMidReveal.endedAt).toBe(1000 + LIGHTNING_MS);
    const endedRevealing = nextLightning(answerLightning(startLightning(["a"], "seed", 1000), true, 2000), 2500);
    expect(endedRevealing.revealing).toBe(false);
  });
});
