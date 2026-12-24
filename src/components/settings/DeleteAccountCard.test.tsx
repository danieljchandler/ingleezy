import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "@/test/support/react/harness";
import { TEST_USER_ID } from "@/test/support/server/session";
import type { SupabaseBackend } from "@/test/support/server/handler";
import { DeleteAccountCard, PRIVACY_EMAIL, deletionRequestHref } from "./DeleteAccountCard";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", async (original) => ({ ...(await original<typeof import("sonner")>()), toast }));

const navigate = vi.hoisted(() => vi.fn());
vi.mock("react-router-dom", async (original) => ({
  ...(await original<typeof import("react-router-dom")>()),
  useNavigate: () => navigate,
}));

let cleanup: (() => void) | undefined;
beforeEach(() => {
  toast.success.mockReset();
  navigate.mockReset();
});
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

function open(subscribed: boolean, seed?: (b: SupabaseBackend) => void) {
  const harness = renderWithProviders(
    <DeleteAccountCard email="sami@example.com" userId={TEST_USER_ID} subscribed={subscribed} />,
    { persona: subscribed ? "standard" : "free", route: "/settings", seed },
  );
  cleanup = harness.cleanup;
  fireEvent.click(screen.getByRole("button", { name: "احذف حسابي" }));
  return harness.backend;
}

const deleteButton = () => screen.getByRole("button", { name: "احذف حسابي نهائياً" });
const type = (value: string) => fireEvent.change(screen.getByLabelText("اكتب «حذف» للتأكيد"), { target: { value } });

describe("DeleteAccountCard", () => {
  it("says what goes, and arms only once the word is typed in either language", () => {
    open(false);
    expect(screen.getByRole("dialog")).toHaveTextContent("لا يمكن التراجع");
    expect(screen.getByRole("dialog")).toHaveTextContent("كلماتك وعباراتك");
    expect(screen.queryByText(/سيُلغى اشتراكك/)).toBeNull();

    expect(deleteButton()).toBeDisabled();
    type("احذف");
    expect(deleteButton()).toBeDisabled();
    type(" حذف ");
    expect(deleteButton()).toBeEnabled();
    type("delete");
    expect(deleteButton()).toBeEnabled();
  });

  it("tells a subscriber that the subscription ends too, and always offers email", () => {
    open(true);
    expect(screen.getByText(/سيُلغى اشتراكك/)).toBeInTheDocument();
    const link = screen.getByRole("link", { name: PRIVACY_EMAIL });
    expect(link).toHaveAttribute("href", deletionRequestHref("sami@example.com", TEST_USER_ID));
    expect(decodeURIComponent(link.getAttribute("href")!)).toContain(TEST_USER_ID);
  });

  it("deletes through the function, then leaves for the home page", async () => {
    const backend = open(false, (b) => b.stubFunction("delete-account", { deleted: true, subscriptions_cancelled: 0 }));
    type("حذف");
    fireEvent.click(deleteButton());

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("حُذف حسابك"));
    expect(navigate).toHaveBeenCalledWith("/", { replace: true });
    expect(backend.callsTo("delete-account").map((call) => call.body)).toEqual([{ confirm: "DELETE" }]);
  });

  it("stays open and says why when nothing was deleted", async () => {
    open(true, (b) =>
      b.stubFunctionFailure("delete-account", 502, { error: "billing_cancel_failed", message: "English for the logs." }),
    );
    type("حذف");
    fireEvent.click(deleteButton());

    expect(await screen.findByRole("alert")).toHaveTextContent("تعذّر إلغاء اشتراكك، فلم نحذف حسابك");
    expect(deleteButton()).toBeEnabled();
    expect(navigate).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });
});
