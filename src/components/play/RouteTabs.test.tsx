import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { RouteTabs } from "./RouteTabs";

/**
 * The tab row Ask, Play and Progress share. Its tabs are links to the old
 * addresses, so the one that is on is marked as the current page and every
 * other one is an ordinary link.
 */

const TABS = [
  { id: "solo", label: "ألعاب الكلمات", to: "/vocab-games" },
  { id: "battles", label: "المعارك", to: "/battles" },
] as const;

function renderTabs(active: "solo" | "battles" | null, aside?: React.ReactNode) {
  return render(
    <MemoryRouter>
      <RouteTabs label="العب" tabs={TABS} active={active} aside={aside} />
    </MemoryRouter>,
  );
}

describe("RouteTabs", () => {
  it("names the row and links every tab to its own address", () => {
    renderTabs("solo");

    const nav = screen.getByRole("navigation", { name: "العب" });
    expect(nav).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "ألعاب الكلمات" })).toHaveAttribute("href", "/vocab-games");
    expect(screen.getByRole("link", { name: "المعارك" })).toHaveAttribute("href", "/battles");
  });

  it("marks only the active tab as the current page", () => {
    renderTabs("battles");

    expect(screen.getByRole("link", { name: "المعارك" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "ألعاب الكلمات" })).not.toHaveAttribute("aria-current");
  });

  it("marks none when no tab is on", () => {
    renderTabs(null);

    for (const link of screen.getAllByRole("link")) expect(link).not.toHaveAttribute("aria-current");
  });

  it("puts the aside at the end of the row", () => {
    renderTabs("solo", <a href="/leaderboard">لوحة الصدارة</a>);

    expect(screen.getByRole("link", { name: "لوحة الصدارة" })).toBeInTheDocument();
  });
});
