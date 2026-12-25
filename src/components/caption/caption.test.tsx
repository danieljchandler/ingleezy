import { act, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { saveInterfaceLanguage } from "@/lib/interfaceLanguage";
import { BandTile, SkillTile, StatBand, WordArt, WordRow, toneAt } from "@/components/caption";

const inRouter = (node: React.ReactNode) => render(<MemoryRouter>{node}</MemoryRouter>);
const art = (root: ParentNode) => root.querySelector("[data-word-art]")?.getAttribute("data-word-art");

afterEach(() => act(() => saveInterfaceLanguage("ar")));

describe("WordArt", () => {
  it("draws the English word beside Arabic chrome, and the Arabic one beside English chrome", () => {
    const { container } = render(<WordArt word="Listen" arabic="استماع" />);
    expect(art(container)).toBe("Listen");

    act(() => saveInterfaceLanguage("en"));
    expect(art(container)).toBe("استماع");
  });

  it("is a picture: no text for screen readers, lookups or the translator", () => {
    const { container } = render(<WordArt word="Listen" />);
    expect(container.textContent).toBe("");
    expect(container.firstChild).toHaveAttribute("aria-hidden", "true");
  });
});

describe("BandTile", () => {
  it("is one link named by its title and subtitle", () => {
    inRouter(<BandTile to="/listening" title="تدريب الاستماع" subtitle="على مستواك" word="Dictation" />);
    expect(screen.getByRole("link", { name: /تدريب الاستماع/ })).toHaveAttribute("href", "/listening");
  });

  it("is a button when it does something instead of going somewhere", () => {
    const onClick = vi.fn();
    inRouter(<BandTile onClick={onClick} title="إملاء" word="Dictation" />);
    screen.getByRole("button", { name: "إملاء" }).click();
    expect(onClick).toHaveBeenCalledOnce();
  });
});

describe("the other blocks", () => {
  it("name themselves by their Arabic label", () => {
    inRouter(
      <>
        <SkillTile to="/skills/read" label="قراءة" word="Read" index={1} />
        <WordRow to="/stories" title="قصص تفاعلية" word="Stories" done />
      </>,
    );
    expect(screen.getByRole("link", { name: "قراءة" })).toHaveAttribute("href", "/skills/read");
    expect(screen.getByRole("link", { name: "اكتملت: قصص تفاعلية" })).toBeInTheDocument();
  });

  it("links a figure when it leads somewhere", () => {
    inRouter(<StatBand stats={[{ value: 14, label: "كلمة", to: "/my-words" }, { value: 2, label: "المستوى" }]} />);
    expect(screen.getByRole("link", { name: "كلمة" })).toHaveAttribute("href", "/my-words");
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });

  it("never gives neighbours in a stack the same ground", () => {
    for (let i = 0; i < 6; i++) expect(toneAt(i)).not.toBe(toneAt(i + 1));
  });
});

describe("a word that is itself the lesson", () => {
  afterEach(() => localStorage.removeItem("ingleezy:interface-language"));

  it("stays English when the chrome is in English", () => {
    localStorage.setItem("ingleezy:interface-language", "en");
    const { container } = render(<WordRow title="صوت p وصوت b" word="p / b" wordArabic="p / b" onClick={() => {}} />);
    const art = container.querySelector("[data-word-art]")!;
    expect(art).toHaveAttribute("data-word-art", "p / b");
    expect(art).toHaveAttribute("lang", "en");
  });
});
