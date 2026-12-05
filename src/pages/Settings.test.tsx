import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "@/test/support/react/harness";
import Settings from "@/pages/Settings";

const setReviewStyleMock = vi.fn();
const fitMock = vi.fn();

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({
    user: { id: "u-1", email: "learner@test.com" },
    isAuthenticated: true,
    loading: false,
    signOut: vi.fn(),
  }),
}));

vi.mock("@/integrations/supabase/client", () => {
  const profileRow = {
    display_name: "Sami",
    preferred_dialect: "Gulf",
    proficiency_level: "beginner",
    weekly_goal: "regular",
    show_on_leaderboard: true,
    learning_reason: null,
    interests: [],
    contribute_audio: false,
    desired_retention: 0.9,
  };
  const makeChain = (table: string) => {
    const res = { data: table === "profiles" ? profileRow : [], error: null };
    const chain: Record<string, unknown> = {};
    for (const method of ["select", "eq", "neq", "in", "order", "limit", "update", "insert", "upsert"]) {
      chain[method] = () => chain;
    }
    chain.maybeSingle = async () => ({ data: table === "profiles" ? profileRow : null, error: null });
    chain.single = async () => ({ data: table === "profiles" ? profileRow : null, error: null });
    chain.then = (resolve: (val: unknown) => void) => Promise.resolve(res).then(resolve);
    return chain;
  };
  return {
    supabase: {
      auth: {
        getUser: async () => ({ data: { user: { id: "u-1" } }, error: null }),
      },
      from: (table: string) => makeChain(table),
      rpc: vi.fn(async () => ({ data: null, error: null })),
      storage: { from: vi.fn() },
    },
  };
});

vi.mock("@/hooks/useReviewStyle", () => ({
  useReviewStyle: () => ({ style: "flashcards", setStyle: setReviewStyleMock }),
}));

vi.mock("@/hooks/useFsrsCalibration", () => ({
  useFsrsCalibration: () => 1.15,
}));

vi.mock("@/hooks/useFsrsWeights", () => ({
  useFsrsWeights: () => ({ weights: null, fittedAt: null, reviews: null, isLoading: false }),
}));

vi.mock("@/hooks/useFsrsFit", () => ({
  useFsrsFit: () => ({
    reviewCount: 420,
    eligible: true,
    isCounting: false,
    isFitting: false,
    result: null,
    error: null,
    fit: fitMock,
  }),
}));

vi.mock("@/hooks/usePushNotifications", () => ({
  usePushNotifications: () => ({ isSupported: false, isSubscribed: false, isBusy: false, permission: "default" }),
}));

vi.mock("@/hooks/useSubscription", () => ({
  useSubscription: () => ({ subscribed: false, tier: "free", openCustomerPortal: vi.fn() }),
}));

let cleanup: (() => void) | undefined;
beforeEach(() => {
  setReviewStyleMock.mockReset();
  fitMock.mockReset();
});
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

describe("Settings — Review style & FSRS-6 controls", () => {
  it("renders review style switch, calibration note, and FSRS-6 fit button", async () => {
    const harness = renderWithProviders(<Settings />);
    cleanup = harness.cleanup;

    await waitFor(() => expect(screen.getByRole("radiogroup", { name: "طريقة المراجعة" })).toBeInTheDocument());

    fireEvent.click(screen.getByRole("radio", { name: "اختبار" }));
    expect(setReviewStyleMock).toHaveBeenCalledWith("quiz");

    expect(screen.getByText(/الجدولة مُعايَرة تلقائياً/)).toBeInTheDocument();
    expect(screen.getByText(/المراجعات المسجّلة: 420 \/ 1000/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "ملاءمة على مراجعاتي" }));
    expect(fitMock).toHaveBeenCalledTimes(1);
  });
});
