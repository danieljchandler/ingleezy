import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import { ArabicText } from "./ArabicText";

const runs = (text: string) => {
  const { container } = render(<ArabicText>{text}</ArabicText>);
  expect(container.textContent).toBe(text);
  return [...container.querySelectorAll("bdi")].map((b) => b.textContent);
};

it("keeps an English question whole, mark and all, and leaves the Arabic full stop", () => {
  expect(runs("نسأل بـ How much is this? عن السعر، ونقول a bag, an apple.")).toEqual(["How much is this?", "a bag, an apple"]);
  expect(runs("لا إنجليزية هنا.")).toEqual([]);
  expect(runs("نقول I am، وhe / she / it is.")).toEqual(["I am", "he / she / it is"]);
  expect(runs("What's هو What is.")).toEqual(["What's", "What is"]);
});
