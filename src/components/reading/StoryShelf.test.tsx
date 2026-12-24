import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it } from "vitest";
import { StoryShelf } from "./StoryShelf";

it("lists a story by its English title, with what a reader chooses by", () => {
  const { container } = render(
    <MemoryRouter>
      <StoryShelf
        linkTo={(id) => `/stories/${id}`}
        stories={[
          { id: "a", title: "The market", titleArabic: "السوق", difficulty: "beginner", dialect: "Gulf", minutes: 3, audio: true },
          { id: "b", title: "Rain", cover: "https://x.test/rain.webp" },
        ]}
      />
    </MemoryRouter>,
  );
  expect(screen.getByRole("link", { name: /The market/ })).toHaveAttribute("href", "/stories/a");
  expect(within(screen.getByRole("heading", { level: 3, name: "The market" })).getByText("The market")).toHaveAttribute("dir", "ltr");
  for (const fact of ["مبتدئ", "3 د قراءة", "صوت", "خليجي"]) expect(screen.getByText(fact)).toBeInTheDocument();
  // No cover: the first real word of the title stands in for one.
  expect(container.querySelector("[data-word-art]")).toHaveAttribute("data-word-art", "market");
  expect(container.querySelectorAll("img")).toHaveLength(1);
});
