import { act } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { renderHookWithProviders } from "@/test/support/react/harness";
import { useTranslateText } from "./useTranslateText";

const ANSWER = {
  detected_dialect: "Gulf",
  used_dialect: "Gulf",
  sentences: [{ english: "Hi.", arabic: "هلا.", literal: "" }],
};

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

describe("useTranslateText", () => {
  it("holds an answer or a reason there is none, never both", async () => {
    const { result, backend, ...harness } = renderHookWithProviders(() => useTranslateText(), { persona: "free" });
    cleanup = harness.cleanup;

    backend.stubFunction("translate-text", ANSWER);
    await act(() => result.current.translate("Hi.", "Gulf"));
    expect(result.current).toMatchObject({ result: ANSWER, failure: null, loading: false });

    backend.stubFunctionCapped("translate-text");
    await act(() => result.current.translate("Hi.", "Gulf"));
    expect(result.current).toMatchObject({ result: null, failure: { kind: "cap" }, loading: false });

    // An empty breakdown would read as "your text had nothing in it".
    backend.stubFunction("translate-text", { ...ANSWER, sentences: [] });
    await act(() => result.current.translate("Hi.", "Gulf"));
    expect(result.current).toMatchObject({ result: null, failure: { kind: "error" } });

    act(() => result.current.reset());
    expect(result.current).toMatchObject({ result: null, failure: null });
  });
});
