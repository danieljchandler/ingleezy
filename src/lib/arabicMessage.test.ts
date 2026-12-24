import { describe, expect, it } from "vitest";
import { arabicMessage } from "./arabicMessage";

describe("arabicMessage", () => {
  it("keeps a message written for the learner", () => {
    expect(arabicMessage(new Error("انتهى رصيدك اليوم"), "تعذّر")).toBe("انتهى رصيدك اليوم");
    expect(arabicMessage("انتهى رصيدك اليوم", "تعذّر")).toBe("انتهى رصيدك اليوم");
  });

  it("replaces a service's English, and anything that is not a message", () => {
    expect(arabicMessage(new Error("Edge Function returned a non-2xx status code"), "تعذّر")).toBe("تعذّر");
    expect(arabicMessage(null, "تعذّر")).toBe("تعذّر");
    expect(arabicMessage({ code: 500 }, "تعذّر")).toBe("تعذّر");
  });
});
