import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { savedRatingColumns, savedRatingFields, undoneRatingFields } from "./reviewRatingFields";

beforeEach(() => {
  savedRatingColumns.resetForTests();
  localStorage.clear();
});

afterEach(() => {
  savedRatingColumns.resetForTests();
  localStorage.clear();
});

describe("reviewRatingFields", () => {
  it("stamps last_result and last_result_at matching reviewedAt", () => {
    expect(savedRatingFields("good", "2026-10-01T12:00:00Z")).toEqual({
      last_result: "good",
      last_result_at: "2026-10-01T12:00:00Z",
    });
    expect(savedRatingFields(null, "2026-10-01T12:00:00Z")).toEqual({
      last_result: null,
      last_result_at: null,
    });
  });

  it("clears both fields on undo", () => {
    expect(undoneRatingFields()).toEqual({ last_result: null, last_result_at: null });
  });

  it("returns empty object when columns are marked missing", () => {
    const now = Date.now();
    savedRatingColumns.markMissing(now);
    expect(savedRatingFields("good", "2026-10-01T12:00:00Z", now + 1000)).toEqual({});
    expect(undoneRatingFields(now + 1000)).toEqual({});
  });
});
