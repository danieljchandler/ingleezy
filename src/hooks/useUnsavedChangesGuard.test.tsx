import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { useUnsavedChangesGuard } from "./useUnsavedChangesGuard";

function Harness({ dirty, go }: { dirty: boolean; go: (href: string) => void }) {
  const { pendingHref, stay, leave } = useUnsavedChangesGuard(dirty, go);
  return (
    <div>
      <a href="/home">Home</a>
      <a href="/elsewhere" target="_blank">New tab</a>
      <a href={`${window.location.pathname}#section`}>Section</a>
      <a href="https://example.com/out">Outside</a>
      {pendingHref && (
        <div role="dialog">
          <span>leaving to {pendingHref}</span>
          <button onClick={stay}>Stay</button>
          <button onClick={leave}>Leave</button>
        </div>
      )}
    </div>
  );
}

/** Clicks a link and reports whether the guard stopped it. The link is then
 *  stopped anyway, at the window, so jsdom never tries to navigate. */
const click = (name: string) => {
  let reachedWindow = false;
  let preventedBefore = false;
  const after = (e: Event) => {
    reachedWindow = true;
    preventedBefore = e.defaultPrevented;
    e.preventDefault();
  };
  window.addEventListener("click", after);
  const ev = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
  act(() => {
    screen.getByText(name).dispatchEvent(ev);
  });
  window.removeEventListener("click", after);
  // The guard both prevents the default and stops propagation, so a stopped
  // link never reaches the window listener.
  return { stopped: !reachedWindow || preventedBefore };
};

describe("useUnsavedChangesGuard", () => {
  it("lets every link through while nothing is unsaved", () => {
    render(<Harness dirty={false} go={vi.fn()} />);
    expect(click("Home").stopped).toBe(false);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("holds an in-app link while edits are unsaved, and asks", () => {
    const go = vi.fn();
    render(<Harness dirty go={go} />);
    expect(click("Home").stopped).toBe(true);
    expect(screen.getByText("leaving to /home")).toBeTruthy();

    fireEvent.click(screen.getByText("Stay"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(go).not.toHaveBeenCalled();

    click("Home");
    fireEvent.click(screen.getByText("Leave"));
    expect(go).toHaveBeenCalledWith("/home");
  });

  it("ignores new tabs, in-page anchors and other sites", () => {
    render(<Harness dirty go={vi.fn()} />);
    for (const name of ["New tab", "Section", "Outside"]) {
      expect(click(name).stopped, name).toBe(false);
      expect(screen.queryByRole("dialog"), name).toBeNull();
    }
  });

  it("asks the browser to confirm closing the tab", () => {
    render(<Harness dirty go={vi.fn()} />);
    const ev = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
  });
});
