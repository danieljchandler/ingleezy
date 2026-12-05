import { fireEvent, screen, waitFor } from "@testing-library/react";
import { Route, Routes, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { renderWithProviders } from "@/test/support/react/harness";
import Ask from "./Ask";
import HowDoISay from "./HowDoISay";
import Translate from "./Translate";
import CultureGuide from "./CultureGuide";
import SavedTranslations from "./SavedTranslations";

/**
 * The Ask page. Its job beyond the mode bodies is routing a question: the box
 * on /ask goes to the mode its script picks, a chip under an answer goes to
 * the culture lens, and in both cases the address changes with it, so the
 * address always names the mode on screen.
 */

const SAY = {
  success: true,
  result: {
    phrase: "تعبان مرة",
    inputMode: "translation",
    translations: [
      { english: "I'm exhausted", arabic: "تعبان مرة", phonetic_ar: "", context: "", naturalness: 5, isPreferred: true },
    ],
    vocabulary: [],
  },
};

const TRANSLATION = {
  detected_dialect: "Gulf",
  used_dialect: "Gulf",
  sentences: [{ english: "Long time no see!", arabic: "من زمان ما شفتك!", literal: "" }],
};

function Where() {
  const { pathname } = useLocation();
  return <output aria-label="address">{pathname}</output>;
}

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

function renderAt(route: string, persona: "free" | "anonymous" = "free") {
  const harness = renderWithProviders(
    <>
      <Routes>
        <Route path="/ask" element={<Ask />} />
        <Route path="/how-do-i-say" element={<HowDoISay />} />
        <Route path="/translate" element={<Translate />} />
        <Route path="/culture-guide" element={<CultureGuide />} />
        <Route path="/translate/saved" element={<SavedTranslations />} />
      </Routes>
      <Where />
    </>,
    {
      persona,
      route,
      seed: (backend) => {
        backend.stubFunction("how-do-i-say", SAY);
        backend.stubFunction("translate-text", TRANSLATION);
        backend.db.seed("saved_text_translations", []);
        backend.db.seed("human_review_requests", []);
      },
    },
  );
  cleanup = harness.cleanup;
  return harness;
}

const address = () => screen.getByRole("status", { name: "address" }).textContent;

describe("/ask, before a question", () => {
  it("shows the box and every mode as a tab, none of them on", () => {
    renderAt("/ask");

    expect(screen.getByRole("heading", { level: 1, name: /اسأل/ })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "سؤالك" })).toBeInTheDocument();
    const tabs = screen.getByRole("navigation", { name: "ما الذي تسأل عنه" });
    expect(tabs.querySelectorAll("a")).toHaveLength(4);
    expect(tabs.querySelector("[aria-current]")).toBeNull();
    expect(screen.getByRole("button", { name: "اسأل" })).toBeDisabled();
  });

  it("sends Arabic to How do I say, with the question, and asks it there once", async () => {
    const { backend } = renderAt("/ask");

    fireEvent.change(screen.getByRole("textbox", { name: "سؤالك" }), { target: { value: "تعبان مرة" } });
    expect(screen.getByText(/عربي: ستحصل على الطريقة الطبيعية/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "اسأل" }));

    expect(await screen.findByText("I'm exhausted")).toBeInTheDocument();
    expect(address()).toBe("/how-do-i-say");
    expect(backend.callsTo("how-do-i-say")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "كيف أقول؟" })).toHaveAttribute("aria-current", "page");
  });

  it("sends English to Translate on Enter", async () => {
    const { backend } = renderAt("/ask");

    const box = screen.getByRole("textbox", { name: "سؤالك" });
    fireEvent.change(box, { target: { value: "Long time no see!" } });
    expect(await screen.findByText(/إنجليزي: ستحصل على شرح/)).toBeInTheDocument();
    fireEvent.keyDown(box, { key: "Enter" });

    expect(await screen.findByText("من زمان ما شفتك!")).toBeInTheDocument();
    expect(address()).toBe("/translate");
    expect(backend.lastCallTo("translate-text")?.body).toMatchObject({ text: "Long time no see!" });
  });

  it("ignores an empty question", () => {
    renderAt("/ask");

    fireEvent.keyDown(screen.getByRole("textbox", { name: "سؤالك" }), { key: "Enter" });

    expect(address()).toBe("/ask");
  });
});

describe("an old address", () => {
  it.each([
    ["/how-do-i-say", "كيف أقول؟"],
    ["/translate", "ترجمة"],
    ["/culture-guide", "آداب وثقافة"],
    ["/translate/saved", "المحفوظة"],
  ])("%s opens the Ask page with its own tab on and no entry box", (route, tab) => {
    renderAt(route);

    expect(screen.getByRole("heading", { level: 1, name: /اسأل/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: tab })).toHaveAttribute("aria-current", "page");
    expect(screen.queryByRole("textbox", { name: "سؤالك" })).not.toBeInTheDocument();
  });
});

describe("the lens chip", () => {
  it("appears under an answer and takes the question to the culture guide", async () => {
    renderAt("/ask");

    fireEvent.change(screen.getByRole("textbox", { name: "سؤالك" }), { target: { value: "تعبان مرة" } });
    fireEvent.click(screen.getByRole("button", { name: "اسأل" }));
    await screen.findByText("I'm exhausted");

    fireEvent.click(await screen.findByRole("button", { name: "هل هذا مناسب هناك؟" }));

    await waitFor(() => expect(address()).toBe("/culture-guide"));
    expect(screen.getByRole("link", { name: "آداب وثقافة" })).toHaveAttribute("aria-current", "page");
  });

  it("is not offered before there is an answer", () => {
    renderAt("/how-do-i-say");

    expect(screen.queryByRole("button", { name: "هل هذا مناسب هناك؟" })).not.toBeInTheDocument();
  });
});

describe("a signed-out visitor", () => {
  it("is told Translate needs a sign-in before sending English to it", async () => {
    renderAt("/ask", "anonymous");

    fireEvent.change(screen.getByRole("textbox", { name: "سؤالك" }), { target: { value: "Long time no see!" } });

    expect(await screen.findByText("إنجليزي: الشرح جملة بجملة يتطلب تسجيل الدخول.")).toBeInTheDocument();
  });

  it("is not offered the culture chip, whose chat would lose the question at sign-in", async () => {
    renderAt("/ask", "anonymous");

    fireEvent.change(screen.getByRole("textbox", { name: "سؤالك" }), { target: { value: "تعبان مرة" } });
    fireEvent.click(screen.getByRole("button", { name: "اسأل" }));
    await screen.findByText("I'm exhausted");

    expect(screen.queryByRole("button", { name: "هل هذا مناسب هناك؟" })).not.toBeInTheDocument();
  });
});
