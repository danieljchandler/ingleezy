import { beforeEach, describe, expect, it } from "vitest";
import { clearPendingInvite, readPendingInvite, savePendingInvite } from "./pendingInvite";

beforeEach(() => localStorage.clear());

describe("a code waiting for its email to be confirmed", () => {
  it("is found again by the same address, however it is typed", () => {
    savePendingInvite(" New@Example.com ", "GOOD-1");
    expect(readPendingInvite("new@example.com")).toBe("GOOD-1");
  });

  it("is never spent by someone else on the same browser", () => {
    savePendingInvite("new@example.com", "GOOD-1");
    expect(readPendingInvite("other@example.com")).toBeNull();
    expect(readPendingInvite(undefined)).toBeNull();
  });

  it("is gone once cleared, and survives a damaged value", () => {
    savePendingInvite("new@example.com", "GOOD-1");
    clearPendingInvite();
    expect(readPendingInvite("new@example.com")).toBeNull();
    localStorage.setItem("ingleezy:pending-invite", "{oops");
    expect(readPendingInvite("new@example.com")).toBeNull();
  });
});
