import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TinyMarkdown } from "./TinyMarkdown";

/** The tutor's Arabic, with the English it quotes made tappable by the host. */
const english = (source: string) => {
  const runs: string[] = [];
  const view = render(
    <TinyMarkdown
      source={source}
      renderEnglishRun={(text) => {
        runs.push(text);
        return <mark>{text}</mark>;
      }}
    />,
  );
  return { runs, container: view.container };
};

describe("TinyMarkdown with renderEnglishRun", () => {
  it("hands over each stretch of English whole, with its own punctuation", () => {
    const { runs, container } = english('قل "Hi! How are you?" لجارك، ثم **see you later**.');

    expect(runs).toEqual(["Hi! How are you?", "see you later"]);
    expect(container.querySelector("strong mark")).toHaveTextContent("see you later");
    // Isolated from the Arabic around it, so its words keep their order.
    expect(container.querySelectorAll("bdi")).toHaveLength(2);
    expect(container).toHaveTextContent('قل "Hi! How are you?" لجارك، ثم see you later.');
  });

  it("leaves the Arabic sentence its own full stop and quotes, and closes a bracket it opened", () => {
    expect(english('أخف من exhausted. وقل "I\'m tired".').runs).toEqual(["exhausted", "I'm tired"]);
    expect(english("الماضي go (went) وليس goed").runs).toEqual(["go (went)", "goed"]);
  });

  it("keeps an English sentence with a bold word in one left-to-right piece", () => {
    // Seen live on 2026-12-25 as "your pen? borrow Can I".
    const { container } = english("مثال: Can I **borrow** your pen? (ممكن أستعير قلمك؟)");

    const outer = container.querySelectorAll("bdi[dir='ltr']");
    expect(outer).toHaveLength(1);
    expect(outer[0]).toHaveTextContent("Can I borrow your pen?");
    expect(outer[0].querySelector("strong")).toHaveTextContent("borrow");
  });

  it("does not join English words with Arabic between them", () => {
    const { container } = english("قل **make** وليس **do** هنا");
    expect(container.querySelector("bdi[dir='ltr']")).toBeNull();
    expect(container.querySelectorAll("bdi")).toHaveLength(2);
  });

  it("lets each paragraph and list item choose its own direction", () => {
    const { container } = english("هذه جملة\n\n- It's raining.\n- الجو ممطر");

    expect([...container.querySelectorAll("p, li")].map((el) => el.getAttribute("dir"))).toEqual(["auto", "ltr", "auto"]);
  });

  it("reads an English reply left to right even with an Arabic word in it", () => {
    const { container } = english("Tap the lend (ليند) card below.\n\nBorrow (بورو): يعني تأخذ شيء من شخص وترجعه");
    expect([...container.querySelectorAll("p")].map((el) => el.getAttribute("dir"))).toEqual(["ltr", "auto"]);
  });

  it("draws a line of dashes as a rule, not as text", () => {
    const { container } = render(<TinyMarkdown source={"First\n---\nSecond"} />);
    expect(container.querySelectorAll("hr")).toHaveLength(1);
    expect([...container.querySelectorAll("p")].map((p) => p.textContent)).toEqual(["First", "Second"]);
  });

  it("leaves text alone without a renderer", () => {
    const { container } = render(<TinyMarkdown source="قل Hello الآن" />);
    expect(container.querySelector("bdi")).toBeNull();
    expect(container).toHaveTextContent("قل Hello الآن");
  });
});
