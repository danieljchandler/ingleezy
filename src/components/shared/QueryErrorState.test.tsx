import { fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "@/test/support/react/harness";
import { QueryErrorState } from "./QueryErrorState";

/**
 * The one thing this component must never do is look like an empty state:
 * a failed fetch has to read as a failure, with a way to try again.
 */

let cleanup: (() => void) | undefined;

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

describe("QueryErrorState", () => {
  it("names a network failure and retries through the caller", () => {
    const onRetry = vi.fn();
    ({ cleanup } = renderWithProviders(<QueryErrorState error={new TypeError("Failed to fetch")} onRetry={onRetry} />));

    expect(screen.getByRole("alert")).toHaveTextContent(/تعذّر الاتصال/);
    fireEvent.click(screen.getByRole("button", { name: /حاول مرة أخرى/ }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("names a server failure and lets the title be overridden", () => {
    const error = Object.assign(new Error("non-2xx"), { context: { status: 503 } });
    ({ cleanup } = renderWithProviders(<QueryErrorState error={error} title="تعذّر تحميل الفيديوهات" onRetry={() => {}} />));

    expect(screen.getByRole("heading", { name: "تعذّر تحميل الفيديوهات" })).toBeInTheDocument();
    expect(screen.getByText(/مشكلة في الخادم/)).toBeInTheDocument();
  });

  it("offers sign-in, not retry, when the session is the problem", () => {
    const onRetry = vi.fn();
    const error = Object.assign(new Error("non-2xx"), { context: { status: 401 } });
    ({ cleanup } = renderWithProviders(<QueryErrorState error={error} onRetry={onRetry} />, { route: "/discover" }));

    fireEvent.click(screen.getByRole("button", { name: /سجّل الدخول/ }));
    expect(onRetry).not.toHaveBeenCalled();
  });
});
