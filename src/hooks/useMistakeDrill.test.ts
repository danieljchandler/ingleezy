import { waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { renderHookWithProviders } from "@/test/support/react/harness";
import { aLearnerError } from "@/test/support/factories";
import { useMistakes } from "./useLearnerErrors";
import { useRecordMistakeDrill, useStartMistakeDrill } from "./useMistakeDrill";

let cleanup: (() => void) | undefined;
afterEach(() => cleanup?.());

const render = () => {
  const requests: Array<Record<string, unknown>> = [];
  const harness = renderHookWithProviders(
    () => ({ list: useMistakes("Gulf"), start: useStartMistakeDrill("Gulf"), record: useRecordMistakeDrill("Gulf") }),
    {
      persona: "free",
      seed: (backend) => {
        backend.db.seed("learner_errors", [aLearnerError({ id: "e1", target_text: "She has a car", source: "writing", error_kind: "article" })]);
        backend.stubFunction("learner-tools", ({ body }: { body: unknown }) => {
          const request = body as Record<string, unknown>;
          requests.push(request);
          if (request.action === "mistake_drill") return {};
          // The server clears the row itself; the page has to go and look.
          backend.db.seed("learner_errors", []);
          return { resolved: 1, missed: 0 };
        });
      },
    },
  );
  cleanup = harness.cleanup;
  return { ...harness, requests };
};

describe("the mistake drill's calls", () => {
  it("asks for the active dialect and reads a missing list as an empty one", async () => {
    const { result, requests } = render();
    await expect(result.current.start.mutateAsync()).resolves.toEqual([]);
    expect(requests).toEqual([{ action: "mistake_drill", dialect: "Gulf" }]);
  });

  it("reads the mistakes again once the results are in", async () => {
    const { result, requests } = render();
    await waitFor(() => expect(result.current.list.data).toHaveLength(1));
    const results = [{ target: "She has a car", answer: "She has a car" }];
    await result.current.record.mutateAsync(results);
    expect(requests).toEqual([{ action: "record_mistake_drill", dialect: "Gulf", results }]);
    await waitFor(() => expect(result.current.list.data).toEqual([]));
  });
});
