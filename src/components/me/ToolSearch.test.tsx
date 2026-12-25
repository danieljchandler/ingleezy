import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ToolSearch } from "./ToolSearch";

const show = (props: { signedIn: boolean; admin: boolean }) =>
  render(
    <MemoryRouter>
      <ToolSearch {...props} />
    </MemoryRouter>,
  );

describe("ToolSearch", () => {
  it("lists nothing until asked, then everything", async () => {
    show({ signedIn: true, admin: false });
    expect(screen.queryAllByRole("link")).toHaveLength(0);

    await userEvent.click(screen.getByRole("button", { name: "اعرض الكل بالترتيب" }));
    expect(screen.getAllByRole("link").length).toBeGreaterThan(35);
    expect(screen.queryByRole("link", { name: /صورة إلى كلمات/ })).toBeNull();
  });

  it("finds a tool by typing part of its name, and says so when there is none", async () => {
    show({ signedIn: true, admin: false });
    const box = screen.getByRole("searchbox", { name: "ابحث في كل الأدوات" });

    await userEvent.type(box, "ورقة");
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.getByRole("link", { name: /ورقة تدريب/ })).toHaveAttribute("href", "/print/worksheet");

    await userEvent.clear(box);
    await userEvent.type(box, "zzz");
    expect(screen.getByRole("status")).toHaveTextContent("لا توجد أداة بهذا الاسم");
  });
});
