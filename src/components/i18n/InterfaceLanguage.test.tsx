import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "@/test/support/react/harness";
import { aProfile } from "@/test/support/factories";
import { applyDocumentDirection } from "@/lib/interfaceLanguage";
import type { DomTranslation } from "@/lib/i18n/domTranslator";
import { InterfaceLanguagePicker } from "./InterfaceLanguagePicker";
import { InterfaceLanguageMount } from "./InterfaceLanguageMount";
import { HybridHelper } from "./HybridHelper";

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  applyDocumentDirection("ar");
});

describe("InterfaceLanguagePicker", () => {
  it("names each option in both languages and saves the pick to the profile", async () => {
    const r = renderWithProviders(<InterfaceLanguagePicker />, {
      persona: "free",
      seed: (b) => b.db.seed("profiles", [aProfile({ interface_language: null })]),
    });
    cleanup = r.cleanup;
    expect(screen.getByRole("radio", { name: /^Arabic العربية$/ })).toHaveAttribute("aria-checked", "true");
    // Let sign-in settle, so the pick has a profile to go to.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    fireEvent.click(screen.getByRole("radio", { name: /^English الإنجليزية$/ }));
    expect(screen.getByRole("radio", { name: /^English الإنجليزية$/ })).toHaveAttribute("aria-checked", "true");
    await waitFor(() => expect(r.backend.db.rows("profiles")[0].interface_language).toBe("en"));
  });
});

describe("InterfaceLanguageMount", () => {
  it("switches the page to English and back", async () => {
    localStorage.setItem("ingleezy:interface-language", "en");
    const r = renderWithProviders(
      <>
        <p>الإعدادات</p>
        <InterfaceLanguageMount />
      </>,
    );
    cleanup = r.cleanup;
    await waitFor(() => expect(screen.getByText("Settings")).toBeInTheDocument());
    expect(document.documentElement.dir).toBe("ltr");
    expect(screen.queryByRole("button", { name: "Show Arabic" })).toBeNull();

    act(() => {
      localStorage.setItem("ingleezy:interface-language", "ar");
      window.dispatchEvent(new CustomEvent("ingleezy:interface-language-changed"));
    });
    await waitFor(() => expect(screen.getByText("الإعدادات")).toBeInTheDocument());
    expect(document.documentElement.dir).toBe("rtl");
  });

  it("shows the Arabic button in hybrid mode", async () => {
    localStorage.setItem("ingleezy:interface-language", "hybrid");
    const r = renderWithProviders(<InterfaceLanguageMount />);
    cleanup = r.cleanup;
    expect(await screen.findByRole("button", { name: "Show Arabic" })).toBeInTheDocument();
  });
});

describe("HybridHelper", () => {
  const fakeTranslation = (): DomTranslation => ({
    stop: vi.fn(),
    isTranslated: (el) => el.id === "label",
    originalText: () => "حفظ",
  });

  it("shows the Arabic of a tapped label without pressing it", () => {
    const pressed = vi.fn();
    const onPaused = vi.fn();
    const r = renderWithProviders(
      <>
        <button id="label" onClick={pressed}>
          Save
        </button>
        <HybridHelper translation={fakeTranslation()} paused={false} onPausedChange={onPaused} />
      </>,
    );
    cleanup = r.cleanup;

    fireEvent.click(screen.getByRole("button", { name: "Show Arabic" }));
    expect(screen.getByText("Tap any text to see it in Arabic")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Save"));
    expect(pressed).not.toHaveBeenCalled();
    expect(screen.getByRole("tooltip")).toHaveTextContent("حفظ");

    fireEvent.click(screen.getByRole("button", { name: /Whole page/ }));
    expect(onPaused).toHaveBeenCalledWith(true);

    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("tooltip")).toBeNull();
    fireEvent.click(screen.getByText("Save"));
    expect(pressed).toHaveBeenCalledTimes(1);
  });

  it("says so when the tap lands on nothing translated", () => {
    const r = renderWithProviders(
      <>
        <p>plain</p>
        <HybridHelper translation={fakeTranslation()} paused={false} onPausedChange={vi.fn()} />
      </>,
    );
    cleanup = r.cleanup;
    fireEvent.click(screen.getByRole("button", { name: "Show Arabic" }));
    fireEvent.click(screen.getByText("plain"));
    expect(screen.getByText(/Nothing to translate there/)).toBeInTheDocument();
  });

  it("offers the way back to English while the page is in Arabic", () => {
    const onPaused = vi.fn();
    const r = renderWithProviders(<HybridHelper translation={null} paused onPausedChange={onPaused} />);
    cleanup = r.cleanup;
    expect(screen.getByText("Showing the page in Arabic")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "English" }));
    expect(onPaused).toHaveBeenCalledWith(false);
  });
});
