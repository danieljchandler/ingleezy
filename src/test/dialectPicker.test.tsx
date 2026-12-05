import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import type { ReactNode } from "react";
import { DIALECT_OPTIONS, normalizeDialectChoice } from "@/config";
import Settings from "@/pages/Settings";
import Onboarding from "@/pages/Onboarding";

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  signOut: vi.fn(),
  user: { id: "user-1", email: "learner@example.com" },
  preferredDialect: "Gulf" as string | null,
  profileUpdate: vi.fn().mockResolvedValue({ error: null }),
  rpc: vi.fn().mockResolvedValue({ error: null }),
}));

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return {
    ...actual,
    useNavigate: () => mocks.navigate,
  };
});

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({
    user: mocks.user,
    isAuthenticated: true,
    loading: false,
    signOut: mocks.signOut,
  }),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      if (table === "profiles") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: () =>
                Promise.resolve({
                  data: {
                    display_name: "Learner",
                    avatar_url: null,
                    preferred_dialect: mocks.preferredDialect,
                    proficiency_level: "beginner",
                    weekly_goal: "regular",
                    show_on_leaderboard: true,
                    learning_reason: null,
                    interests: [],
                    contribute_audio: false,
                    desired_retention: 0.9,
                  },
                  error: null,
                }),
            }),
          }),
          update: (payload: Record<string, unknown>) => ({
            eq: () => mocks.profileUpdate(payload),
          }),
        };
      }
      const chain = {
        select: () => chain,
        eq: () => chain,
        neq: () => chain,
        not: () => chain,
        order: () => chain,
        range: () => chain,
        then: (resolve: (val: unknown) => void) =>
          Promise.resolve({ data: [], count: 0, error: null }).then(resolve),
        update: () => ({ eq: () => Promise.resolve({ error: null }) }),
      };
      return chain;
    },
    rpc: (...args: unknown[]) => mocks.rpc(...args),
  },
}));

vi.mock("@/components/layout/AppShell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/components/settings/HomeLayoutEditor", () => ({
  HomeLayoutEditor: () => null,
}));

vi.mock("@/components/settings/DisplayPrefsEditor", () => ({
  DisplayPrefsEditor: () => null,
}));

vi.mock("@/hooks/useLeechPrefs", () => ({
  useLeechPrefs: () => ({ enabled: true, setEnabled: vi.fn() }),
}));

vi.mock("@/hooks/useRootFamilyPrefs", () => ({
  useRootFamilyPrefs: () => ({ enabled: true, setEnabled: vi.fn() }),
}));

vi.mock("@/hooks/useFeatureHints", () => ({
  useFeatureHints: () => ({ enabled: true, setEnabled: vi.fn() }),
}));

vi.mock("@/hooks/useSubscription", () => ({
  useSubscription: () => ({
    subscribed: false,
    tier: "free",
    openCustomerPortal: vi.fn(),
  }),
}));

vi.mock("@/hooks/usePushNotifications", () => ({
  usePushNotifications: () => ({
    isSupported: false,
    isSubscribed: false,
    isBusy: false,
    permission: "default",
    subscribe: vi.fn(),
    unsubscribe: vi.fn(),
  }),
}));

const LEGACY_GULF_SUBDIALECTS = [
  "Saudi",
  "Kuwaiti",
  "Emirati",
  "Qatari",
  "Bahraini",
  "Omani",
  "UAE",
  "Khaleeji",
] as const;

describe("DIALECT_OPTIONS & normalizeDialectChoice", () => {
  it("exports only Gulf, Egyptian, and Yemeni with id, labelAr, desc, and flag", () => {
    expect(DIALECT_OPTIONS.map((d) => d.id)).toEqual(["Gulf", "Egyptian", "Yemeni"]);
    for (const option of DIALECT_OPTIONS) {
      expect(option.labelAr.length).toBeGreaterThan(0);
      expect(option.desc.length).toBeGreaterThan(0);
      expect(option.flag.length).toBeGreaterThan(0);
    }
  });

  it("maps legacy Gulf sub-dialects case-insensitively to Gulf", () => {
    for (const legacy of LEGACY_GULF_SUBDIALECTS) {
      expect(normalizeDialectChoice(legacy)).toBe("Gulf");
      expect(normalizeDialectChoice(legacy.toLowerCase())).toBe("Gulf");
      expect(normalizeDialectChoice(`  ${legacy.toUpperCase()}  `)).toBe("Gulf");
    }
  });

  it("preserves Gulf, Egyptian, and Yemeni and defaults unknown values to Gulf", () => {
    expect(normalizeDialectChoice("Gulf")).toBe("Gulf");
    expect(normalizeDialectChoice("egyptian")).toBe("Egyptian");
    expect(normalizeDialectChoice("YEMENI")).toBe("Yemeni");
    expect(normalizeDialectChoice("")).toBe("Gulf");
    expect(normalizeDialectChoice(null)).toBe("Gulf");
    expect(normalizeDialectChoice(undefined)).toBe("Gulf");
    expect(normalizeDialectChoice("Levantine")).toBe("Gulf");
  });
});

const renderWithQuery = (ui: ReactNode) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
};

describe("Settings & Onboarding dialect pickers", () => {
  beforeEach(() => {
    mocks.preferredDialect = "Gulf";
    mocks.profileUpdate.mockClear();
    mocks.rpc.mockClear();
    mocks.navigate.mockClear();
  });

  it("renders the exact same three dialect options in Settings and Onboarding", async () => {
    const { unmount } = renderWithQuery(<Settings />);

    const dialectHeading = await screen.findByText("لهجتك");
    const dialectSection = dialectHeading.closest("section")!;
    const settingsButtons = within(dialectSection).getAllByRole("button");

    expect(settingsButtons).toHaveLength(DIALECT_OPTIONS.length);
    expect(settingsButtons.map((btn) => btn.textContent)).toEqual(
      DIALECT_OPTIONS.map((d) => `${d.flag}${d.labelAr}`),
    );
    expect(screen.queryByText("سعودي")).not.toBeInTheDocument();
    expect(screen.queryByText("كويتي")).not.toBeInTheDocument();
    expect(screen.queryByText("إماراتي")).not.toBeInTheDocument();

    for (const button of settingsButtons) {
      expect(button.className).toContain("text-start");
      expect(button.className).not.toContain("text-left");
    }

    const levelHeading = screen.getByText("مستواك في الإنجليزية");
    const levelButtons = within(levelHeading.closest("section")!).getAllByRole("button");
    for (const button of levelButtons) {
      expect(button.className).toContain("text-start");
      expect(button.className).not.toContain("text-left");
    }

    unmount();

    renderWithQuery(<Onboarding />);

    fireEvent.click(screen.getByRole("button", { name: /لنبدأ/ }));
    expect(await screen.findByText("ما لهجتك؟")).toBeInTheDocument();

    const onboardingDialectLabels = DIALECT_OPTIONS.map((d) => {
      const btn = screen.getByRole("button", { name: new RegExp(d.labelAr) });
      expect(btn).toHaveTextContent(d.flag);
      expect(btn).toHaveTextContent(d.desc);
      expect(btn).toHaveClass("text-start");
      return d.id;
    });
    expect(onboardingDialectLabels).toEqual(["Gulf", "Egyptian", "Yemeni"]);
    expect(screen.queryByText("سعودي")).not.toBeInTheDocument();
  });

  it("normalizes a legacy saved Gulf sub-dialect in Settings to Gulf on load and save", async () => {
    mocks.preferredDialect = "Saudi";

    renderWithQuery(<Settings />);

    const dialectHeading = await screen.findByText("لهجتك");
    const dialectSection = dialectHeading.closest("section")!;
    const gulfButton = within(dialectSection).getByRole("button", { name: /خليجي/ });
    const egyptianButton = within(dialectSection).getByRole("button", { name: /مصري/ });

    expect(gulfButton).toHaveClass("border-primary", "bg-primary/5");
    expect(gulfButton.querySelector("svg")).not.toBeNull();
    expect(egyptianButton).not.toHaveClass("bg-primary/5");
    expect(egyptianButton.querySelector("svg")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "حفظ التغييرات" }));

    await waitFor(() => {
      expect(mocks.profileUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ preferred_dialect: "Gulf" }),
      );
    });
  });

  it("allows selecting Yemeni in Settings and saves Yemeni", async () => {
    mocks.preferredDialect = "Emirati";

    renderWithQuery(<Settings />);

    const dialectHeading = await screen.findByText("لهجتك");
    const dialectSection = dialectHeading.closest("section")!;
    const yemeniButton = within(dialectSection).getByRole("button", { name: /يمني/ });

    fireEvent.click(yemeniButton);
    expect(yemeniButton).toHaveClass("border-primary", "bg-primary/5");

    fireEvent.click(screen.getByRole("button", { name: "حفظ التغييرات" }));

    await waitFor(() => {
      expect(mocks.profileUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ preferred_dialect: "Yemeni" }),
      );
    });
  });
});
