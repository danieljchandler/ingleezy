import { afterEach, describe, expect, it } from "vitest";
import { SHARED_MODULE as EDGE_SHARED_MODULE } from "../../supabase/functions/_shared/sharedModule";
import { keepExplainIn } from "./explainIn";
import { forDialect, glossFor, isSharedWord, modulesFor, SHARED_MODULE } from "./glosses";

const word = { word_arabic: "ما اسمك؟", dialect_module: SHARED_MODULE, glosses: { Egyptian: "اسمك إيه؟", Yemeni: " " } };

describe("what a dialect calls a word", () => {
  afterEach(() => localStorage.clear());

  it("uses the dialect's own form, and the simple Arabic where there is none", () => {
    expect(glossFor(word, "Egyptian")).toBe("اسمك إيه؟");
    expect(glossFor(word, "Yemeni")).toBe("ما اسمك؟");
    expect(glossFor(word, "Gulf")).toBe("ما اسمك؟");
  });

  it("survives a column that is not an object", () => {
    for (const glosses of [null, undefined, "x", ["x"], { Gulf: 3 }]) expect(glossFor({ word_arabic: "أ", glosses }, "Gulf")).toBe("أ");
  });

  it("hands a shared word over as the learner's own dialect, and leaves the rest alone", () => {
    expect(forDialect(word, "Egyptian")).toMatchObject({ word_arabic: "اسمك إيه؟", dialect_module: "Egyptian" });
    expect(forDialect({ word_arabic: "أ", dialect_module: "Gulf" }, "Egyptian").dialect_module).toBe("Gulf");
  });

  it("gives the simple Arabic of a shared word to someone who asked for it", () => {
    keepExplainIn("fusha");
    expect(forDialect(word, "Egyptian")).toMatchObject({ word_arabic: "ما اسمك؟", dialect_module: "Egyptian" });
  });

  it("reads the dialect and the shared course, under the name the functions use", () => {
    expect(modulesFor("Gulf")).toEqual(["Gulf", "All"]);
    expect(isSharedWord(word)).toBe(true);
    expect(isSharedWord({ dialect_module: "Gulf" })).toBe(false);
    expect(SHARED_MODULE).toBe(EDGE_SHARED_MODULE);
  });
});
