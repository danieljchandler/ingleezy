import { beforeEach, describe, expect, it } from "vitest";
import { forgetReferral, inviteUrl, readJoinParams, readReferral, referralUrl, rememberReferral } from "./joinLink";

beforeEach(() => localStorage.clear());

describe("readJoinParams", () => {
  it("opens sign-up for a join link, an invite or a friend's link, and sign-in otherwise", () => {
    expect(readJoinParams("?mode=signup")).toEqual({ signup: true, invite: "" });
    expect(readJoinParams("?invite=abcd2345")).toEqual({ signup: true, invite: "ABCD2345" });
    expect(readJoinParams("?ref=ABCD2345").signup).toBe(true);
    expect(readJoinParams("")).toEqual({ signup: false, invite: "" });
  });

  it("does not put anything but a code in the form", () => {
    expect(readJoinParams("?invite=<b>hello</b>")).toEqual({ signup: false, invite: "" });
  });
});

describe("the friend's code", () => {
  it("is kept until it is redeemed, and the first friend keeps the credit", () => {
    rememberReferral("?ref=gvqx7rpm");
    rememberReferral("?ref=SECOND22");
    rememberReferral("");
    expect(readReferral()).toBe("GVQX7RPM");
    forgetReferral();
    expect(readReferral()).toBeNull();
  });

  it("ignores what is not a code", () => {
    rememberReferral("?ref=a b");
    expect(readReferral()).toBeNull();
  });
});

it("links to the address the app is open at", () => {
  expect(referralUrl("GVQX7RPM")).toBe(`${window.location.origin}/?ref=GVQX7RPM`);
  expect(inviteUrl("ABCD2345")).toBe(`${window.location.origin}/auth?invite=ABCD2345`);
});
