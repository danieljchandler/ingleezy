import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { renderWithProviders } from "@/test/support/react/harness";
import { TEST_USER_ID } from "@/test/support/server/session";
import type { SupabaseBackend } from "@/test/support/server/handler";
import { TutorMemoryCard } from "./TutorMemoryCard";

const aMemory = (over: Record<string, unknown> = {}) => ({
  user_id: TEST_USER_ID,
  dialect: "Gulf",
  summary: "يخلط بين since وfor.",
  open_questions: ["متى نحذف the؟"],
  turns_seen: 8,
  updated_at: "2026-12-10T09:00:00Z",
  ...over,
});

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

function show(seed: (backend: SupabaseBackend) => void) {
  const harness = renderWithProviders(<TutorMemoryCard />, { persona: "free", seed });
  cleanup = harness.cleanup;
  fireEvent.click(screen.getByRole("heading", { name: "ما يتذكّره المعلّم عنك" }));
  return harness.backend;
}

describe("TutorMemoryCard", () => {
  it("shows the notes, and clears only the ones asked for", async () => {
    const backend = show((b) => b.db.seed("learner_ai_memory", [aMemory(), aMemory({ dialect: "Egyptian", summary: "يحب الأمثلة." })]));
    expect(await screen.findByText("يخلط بين since وfor.")).toBeInTheDocument();
    expect(screen.getByText("يحب الأمثلة.")).toBeInTheDocument();
    expect(screen.getAllByText("متى نحذف the؟")).toHaveLength(2);

    const gulf = screen.getByText("يخلط بين since وfor.").parentElement!;
    fireEvent.click(gulf.querySelector("button")!);
    // Nothing goes until the learner confirms.
    expect(backend.db.rows("learner_ai_memory")).toHaveLength(2);
    fireEvent.click(await screen.findByRole("button", { name: "احذفها" }));

    await waitFor(() => expect(backend.db.rows("learner_ai_memory")).toHaveLength(1));
    expect(backend.db.rows("learner_ai_memory")[0].dialect).toBe("Egyptian");
  });

  it("explains itself when there is nothing yet", async () => {
    show((b) => b.db.seed("learner_ai_memory", []));
    expect(await screen.findByText(/لا ملاحظات بعد/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "احذف الملاحظات" })).toBeNull();
  });

  it("does not call an unread memory an empty one", async () => {
    show((b) => b.db.failAlways("learner_ai_memory", 500));
    expect(await screen.findByRole("alert", {}, { timeout: 5000 })).toHaveTextContent("تعذّر تحميل الملاحظات");
    expect(screen.queryByText(/لا ملاحظات بعد/)).toBeNull();
  });
});
