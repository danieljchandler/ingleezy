import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createMountFlag } from "./mountFlag";

const flag = createMountFlag();
const Raiser = ({ active }: { active?: boolean }) => {
  flag.useRaise(active);
  return null;
};
const Reader = () => <p>{flag.useIsRaised() ? "up" : "down"}</p>;

describe("createMountFlag", () => {
  it("is up while anyone holds it, and down after the last one goes", () => {
    const { rerender } = render(<><Reader /><Raiser key="a" /><Raiser key="b" /></>);
    expect(screen.getByText("up")).toBeInTheDocument();

    // Two pages overlap during a route change; the first to leave must not lower it.
    rerender(<><Reader /><Raiser key="b" /></>);
    expect(screen.getByText("up")).toBeInTheDocument();

    rerender(<Reader />);
    expect(screen.getByText("down")).toBeInTheDocument();
  });

  it("follows the active argument", () => {
    const { rerender } = render(<><Reader /><Raiser active={false} /></>);
    expect(screen.getByText("down")).toBeInTheDocument();
    rerender(<><Reader /><Raiser active /></>);
    expect(screen.getByText("up")).toBeInTheDocument();
  });
});
