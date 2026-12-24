import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { LevelJourneyCard, RECHECK_AFTER_DAYS } from "./LevelJourneyCard";

/**
 * The assessed-level card. What matters: it only ever charts SERVER history
 * (the hook fetches, never composes), it filters to the active dialect, it
 * celebrates a measured move up, and the re-check nudge appears exactly when
 * the latest assessment goes stale — that nudge is the whole "recurring" in
 * recurring placement.
 */

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke } },
}));
vi.mock("@/contexts/DialectContext", () => ({
  useDialect: () => ({ activeDialect: "Gulf" }),
}));

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

const row = (over: Record<string, unknown> = {}) => ({
  dialect: "Gulf",
  cefr_level: "B1",
  confidence: 80,
  taken_at: daysAgo(10),
  ...over,
});

function mount() {
  return render(
    <MemoryRouter>
      <LevelJourneyCard />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  invoke.mockReset();
});

describe("LevelJourneyCard", () => {
  it("invites a never-placed learner to find their level", async () => {
    invoke.mockResolvedValue({ data: { history: [] }, error: null });
    mount();
    expect(await screen.findByRole("link", { name: "حدّد مستواي" })).toBeInTheDocument();
  });

  it("shows the latest level and stays quiet while fresh", async () => {
    invoke.mockResolvedValue({ data: { history: [row()] }, error: null });
    mount();
    // Once: a chart needs a second assessment to say anything.
    expect(await screen.findAllByText("B1")).toHaveLength(1);
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "أعد تحديد مستواي" })).not.toBeInTheDocument();
    expect(screen.getByText(/قبل 10 أيام/)).toBeInTheDocument();
  });

  it("nudges a re-check once the assessment is stale", async () => {
    invoke.mockResolvedValue({
      data: { history: [row({ taken_at: daysAgo(RECHECK_AFTER_DAYS + 5) })] },
      error: null,
    });
    mount();
    expect(await screen.findByRole("link", { name: "أعد تحديد مستواي" })).toBeInTheDocument();
  });

  it("celebrates a measured move up", async () => {
    invoke.mockResolvedValue({
      data: {
        history: [
          row({ cefr_level: "A2", taken_at: daysAgo(100) }),
          row({ cefr_level: "B1", taken_at: daysAgo(1) }),
        ],
      },
      error: null,
    });
    mount();
    expect(await screen.findByText("كنت في A2، وصرت في B1.")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "سجل المستويات" }).children).toHaveLength(2);
  });

  it("charts only the active dialect", async () => {
    invoke.mockResolvedValue({
      data: {
        history: [
          row({ dialect: "Egyptian", cefr_level: "C1" }),
          row({ cefr_level: "A2" }),
        ],
      },
      error: null,
    });
    mount();
    // The headline level is the Gulf one; the Egyptian C1 must not leak in.
    await waitFor(() => expect(screen.getAllByText("A2").length).toBeGreaterThan(0));
    expect(screen.queryByText("C1")).not.toBeInTheDocument();
  });

  it("renders nothing until the history has answered", async () => {
    invoke.mockReturnValue(new Promise(() => {}));
    const { container } = mount();
    expect(container).toBeEmptyDOMElement();
  });

  it("says so when the history cannot be read, and asks again on retry", async () => {
    invoke.mockResolvedValueOnce({ data: null, error: new Error("boom") });
    mount();
    expect(await screen.findByText("تعذّر تحميل سجل مستواك")).toBeInTheDocument();

    invoke.mockResolvedValue({ data: { history: [row()] }, error: null });
    fireEvent.click(screen.getByRole("button", { name: "حاول مرة أخرى" }));
    expect(await screen.findByText("B1")).toBeInTheDocument();
  });
});
