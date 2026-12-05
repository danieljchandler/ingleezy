import { fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SoundSpotlightEntry } from "@/hooks/useTopic";
import { renderWithProviders } from "@/test/support/react/harness";
import { SoundSpotlight } from "./SoundSpotlight";

/**
 * The lesson's pronunciation notes.
 *
 * Authored in the lesson spreadsheet's "SOUND SPOTLIGHT" column and, for a long
 * time, dropped on the floor at import — this is the surface that finally
 * renders them. Each row is a sound, an Arabic example, and a sentence about
 * what an English speaker gets wrong; any of the three can be missing, because
 * the spreadsheet lets an author fill in only what they had to say.
 */

const tts = vi.hoisted(() => ({
  asked: [] as Array<{ text: string; skip?: boolean; dialect?: string; voice?: string }>,
  url: "blob:sound" as string | null,
}));
vi.mock("@/hooks/useAzureTTS", () => ({
  useAzureTTS: (options: { text: string; skip?: boolean; dialect?: string; voice?: string }) => {
    tts.asked.push(options);
    return { ttsUrl: options.skip ? null : tts.url, isLoading: false, regenerate: vi.fn() };
  },
}));

const play = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/useAudioPlayer", () => ({
  useAudioPlayer: () => ({ play, stop: vi.fn(), isPlaying: false }),
}));

beforeEach(() => {
  tts.asked = [];
  tts.url = "blob:sound";
  play.mockReset();
  localStorage.clear();
});

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  localStorage.clear();
});

const entries: SoundSpotlightEntry[] = [
  { sound: "p", example: "pen", explanation: "نفثة هواء خفيفة عند نطق الصوت." },
  { sound: "v", example: "van", explanation: "اهتزاز في الشفة السفلى مع الأسنان." },
];

let cleanup: (() => void) | undefined;

function renderSpotlight(list: SoundSpotlightEntry[] = entries, dialect = "Gulf") {
  localStorage.setItem("ingleezy_dialect_module", dialect);
  const harness = renderWithProviders(<SoundSpotlight entries={list} />);
  cleanup = harness.cleanup;
  return harness;
}

const toggle = () => screen.getByRole("button", { name: /أصوات هذا الدرس/ });

describe("SoundSpotlight — deciding whether to appear", () => {
  it("renders nothing when the lesson has no notes", () => {
    const { container } = renderSpotlight([]);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing when every row is blank", () => {
    // The parser emits a row per spreadsheet line, including the empty ones
    // left behind by an author's spacing.
    const { container } = renderSpotlight([{}, { sound: "", example: "", explanation: "" }]);
    expect(container).toBeEmptyDOMElement();
  });

  it("appears for a row with only an explanation", () => {
    renderSpotlight([{ explanation: "Arabic has no p." }]);
    expect(screen.getByText("Arabic has no p.")).toBeInTheDocument();
  });

  it("appears for a row with only a sound", () => {
    renderSpotlight([{ sound: "p" }]);
    expect(screen.getByText("p")).toBeInTheDocument();
  });

  it("drops the blank rows and keeps the rest", () => {
    renderSpotlight([{}, entries[0], {}]);
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });
});

describe("SoundSpotlight — the rows", () => {
  it("shows the sound, the example and the explanation", () => {
    renderSpotlight();
    expect(screen.getByText("p")).toBeInTheDocument();
    expect(screen.getByText("pen")).toBeInTheDocument();
    expect(screen.getByText("نفثة هواء خفيفة عند نطق الصوت.")).toBeInTheDocument();
  });

  it("keeps every row the lesson authored", () => {
    renderSpotlight();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  it("marks the English sound and example left-to-right", () => {
    renderSpotlight();
    expect(screen.getByText("pen")).toHaveAttribute("dir", "ltr");
    expect(screen.getByText("p")).toHaveAttribute("dir", "ltr");
  });

  it("leaves the example out when there is none", () => {
    renderSpotlight([{ sound: "p", explanation: "Stronger puff of air than b." }]);
    expect(screen.queryByRole("button", { name: /^شغّل/ })).not.toBeInTheDocument();
  });

  it("keeps two rows apart even when they name the same sound", () => {
    // The key is built from the sound, so a lesson covering p twice — initial
    // and medial, say — would collide without the index.
    renderSpotlight([
      { sound: "p", example: "pen" },
      { sound: "p", example: "apple" },
    ]);
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });
});

describe("SoundSpotlight — hearing an example", () => {
  it("offers to play each example", () => {
    renderSpotlight();
    expect(screen.getByRole("button", { name: "شغّل pen" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "شغّل van" })).toBeInTheDocument();
  });

  it("plays the clip that was made for that example", () => {
    renderSpotlight();
    fireEvent.click(screen.getByRole("button", { name: "شغّل pen" }));
    expect(play).toHaveBeenCalledWith("blob:sound");
  });

  it("always synthesises in the English Azure voice regardless of the learner's dialect", () => {
    renderSpotlight(entries, "Egyptian");
    expect(
      tts.asked.every(
        (ask) => ask.dialect === "English" && ask.voice === "en-US-JennyNeural",
      ),
    ).toBe(true);
  });

  it("asks for nothing when a row has no example", () => {
    renderSpotlight([{ sound: "p", explanation: "Stronger puff of air than b." }]);
    expect(tts.asked[0]).toMatchObject({ skip: true });
  });

  it("treats a whitespace-only example as no example", () => {
    renderSpotlight([{ sound: "p", example: "   " }]);
    expect(tts.asked[0]).toMatchObject({ skip: true });
  });

  it("offers a button before any clip exists, since tapping is what asks for one", () => {
    // Gating the button on `ttsUrl` would leave a lazily-armed row with no way
    // to ask for its clip.
    tts.url = null;
    renderSpotlight();
    expect(screen.getAllByRole("button", { name: /^شغّل/ })).toHaveLength(2);
  });
});

const lastAskFor = (text: string) => tts.asked.filter((a) => a.text === text).at(-1);

describe("SoundSpotlight — collapsing", () => {
  it("starts open, because the notes are the point", () => {
    renderSpotlight();
    expect(toggle()).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("pen")).toBeVisible();
  });

  it("closes on a tap", () => {
    // Hidden rather than unmounted, so the clips survive — see the reopening
    // case below.
    renderSpotlight();
    fireEvent.click(toggle());
    expect(toggle()).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText("pen")).not.toBeVisible();
  });

  it("opens again", () => {
    renderSpotlight();
    fireEvent.click(toggle());
    fireEvent.click(toggle());
    expect(screen.getByText("pen")).toBeVisible();
  });

  it("turns the chevron over when open", () => {
    const { container } = renderSpotlight();
    expect(container.querySelector("svg")?.getAttribute("class")).toContain("rotate-180");
    fireEvent.click(toggle());
    expect(container.querySelector("svg")?.getAttribute("class")).not.toContain("rotate-180");
  });

  it("keeps the clips it has already made when reopened", () => {
    // The rows used to be unmounted, so each one's useAzureTTS tore down and
    // revoked its blob. Reopening remounted them and re-synthesised every
    // example: a learner who folded the panel away to see the vocabulary and
    // folded it back paid for a full round of TTS calls, twice over for a
    // two-sound lesson.
    renderSpotlight();
    fireEvent.click(screen.getAllByRole("button", { name: /^شغّل/ })[0]);
    expect(lastAskFor("pen")?.skip).toBe(false);

    fireEvent.click(toggle());
    fireEvent.click(toggle());

    // Still armed, so the row never went back to asking for nothing — which is
    // what a remount would have done.
    expect(lastAskFor("pen")?.skip).toBe(false);
  });

  it("requests no clip before anything is tapped", () => {
    // The panel opens by default, so an eager row meant loading a lesson fired
    // a TTS request per sound whether or not the learner ever tapped a speaker.
    renderSpotlight();
    expect(tts.asked.filter((a) => !a.skip)).toHaveLength(0);
    expect(play).not.toHaveBeenCalled();
  });

  it("requests only the clip that was tapped", () => {
    renderSpotlight();
    fireEvent.click(screen.getAllByRole("button", { name: /^شغّل/ })[0]);
    expect(tts.asked.filter((a) => !a.skip)).toHaveLength(1);
  });
});
