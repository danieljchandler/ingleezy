import { expect, it } from "vitest";
import { FORMAT_META, LENGTH_META } from "./listenLabels";

it("names every stored format and length in Arabic", () => {
  expect(Object.keys(FORMAT_META)).toEqual(["podcast", "ted", "interview", "story"]);
  expect(Object.keys(LENGTH_META)).toEqual(["short", "medium", "long"]);
  for (const { label } of [...Object.values(FORMAT_META), ...Object.values(LENGTH_META)]) {
    expect(label).toMatch(/^[\u0621-\u0652 ]+$/);
  }
});
