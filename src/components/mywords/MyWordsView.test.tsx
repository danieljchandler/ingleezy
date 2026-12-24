import { fireEvent, render as rtlRender, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { UserPhrase } from "@/hooks/useUserPhrases";
import type { UserVocabularyWord } from "@/hooks/useUserVocabulary";
import { aUserPhrase, aUserVocabulary, many, phraseId, vocabId } from "@/test/support/factories";
import { MyWordsView, ROWS_PER_STEP, type MyWordsViewProps } from "./MyWordsView";

/** The My Words screen as drawn. The page's data, filters and deletes are covered in e2e/my-words.spec.ts. */

const words = (count: number) =>
  many(aUserVocabulary, count, (index) => ({ id: vocabId(index), word_english: `word ${index + 1}` })) as unknown as UserVocabularyWord[];
const phrases = (count: number) =>
  many(aUserPhrase, count, (index) => ({ id: phraseId(index), phrase_english: `phrase ${index + 1}` })) as unknown as UserPhrase[];

function render(over: Partial<MyWordsViewProps> = {}) {
  const noop = () => {};
  const props: MyWordsViewProps = {
    tab: "words", onTab: vi.fn(), words: words(3), phrases: phrases(2), savedWords: 3, savedPhrases: 2,
    due: 0, onReview: vi.fn(), dialect: "خليجي", mixAll: false, onMixAll: vi.fn(), search: "", onSearch: vi.fn(),
    sort: "newest", onSort: vi.fn(), filters: [], onClearFilters: vi.fn(), withoutFamily: 0, findingFamilies: false,
    onFindFamilies: noop, selected: null, onSelecting: noop, onToggleSelected: vi.fn(), onSelectAll: vi.fn(),
    onDeleteSelected: vi.fn(), onOpenWord: vi.fn(), onOpenPhrase: vi.fn(), onTypeWord: noop, onSuggest: noop,
    onFromText: noop, onAnki: noop, onPrint: noop, ...over,
  };
  const view = rtlRender(<MyWordsView {...props} />);
  return { props, update: (next: Partial<MyWordsViewProps>) => view.rerender(<MyWordsView {...props} {...next} />) };
}
const rows = (name = "الكلمات") => within(screen.getByRole("list", { name })).getAllByRole("listitem");

describe("the list", () => {
  it("draws a long list a hundred rows at a time", () => {
    render({ words: words(250), savedWords: 250 });
    expect(rows()).toHaveLength(ROWS_PER_STEP);

    fireEvent.click(screen.getByRole("button", { name: "أظهر المزيد (150)" }));
    expect(rows()).toHaveLength(200);
  });

  it("starts from the top again when the question changes", () => {
    const { update } = render({ words: words(250), savedWords: 250 });
    fireEvent.click(screen.getByRole("button", { name: "أظهر المزيد (150)" }));

    update({ words: words(150), search: "word" });
    expect(rows()).toHaveLength(ROWS_PER_STEP);
  });

  it("opens the card tapped, word or phrase", () => {
    const { props, update } = render();
    fireEvent.click(screen.getByRole("button", { name: /word 2/ }));
    expect(props.onOpenWord).toHaveBeenCalledWith(props.words[1]);

    update({ tab: "phrases" });
    fireEvent.click(screen.getByRole("button", { name: /phrase 1/ }));
    expect(props.onOpenPhrase).toHaveBeenCalledWith(props.phrases[0]);
  });
});

describe("tabs, search and filters", () => {
  it("counts what is saved, and what matches while searching", () => {
    const { update } = render();
    expect(screen.getByRole("button", { name: "العبارات 2" })).toBeInTheDocument();

    update({ search: "phrase 1", words: [], phrases: phrases(1) });
    expect(screen.getByRole("button", { name: "العبارات 1" })).toBeInTheDocument();
  });

  it("shows no count, rather than 0, until the list has loaded", () => {
    render({ savedWords: undefined, words: [] });
    expect(screen.getByRole("button", { name: "الكلمات" })).toBeInTheDocument();
  });

  it("points at the other tab when the match is there", () => {
    const { props } = render({ search: "phrase", words: [] });

    fireEvent.click(screen.getByRole("button", { name: "أظهر العبارات المطابقة (2)" }));
    expect(props.onTab).toHaveBeenCalledWith("phrases");
  });

  it("says on the button how many filters are on", () => {
    render({
      mixAll: true,
      filters: [{ name: "الوسوم", options: [{ key: "food", label: "#food" }], value: "food", onPick: vi.fn() }],
    });
    expect(screen.getByRole("button", { name: "التصفية، 2 مفعّلة" })).toBeInTheDocument();
  });

  it("turns a filter off by tapping it again", () => {
    const onPick = vi.fn();
    render({ filters: [{ name: "الوسوم", options: [{ key: "food", label: "#food", count: 1 }], value: "food", onPick }] });

    fireEvent.click(screen.getByRole("button", { name: /#food/, pressed: true }));
    expect(onPick).toHaveBeenCalledWith(null);
  });
});

describe("what is due", () => {
  it("shows how many and starts the review", () => {
    const { props } = render({ due: 7 });
    fireEvent.click(screen.getByRole("button", { name: "راجع 7 مستحقة" }));
    expect(props.onReview).toHaveBeenCalled();
  });

  it("is absent when nothing is", () => {
    render();
    expect(screen.queryByRole("region", { name: "المراجعة" })).toBeNull();
  });
});

describe("selecting", () => {
  it("ticks rows instead of opening them", () => {
    const { props } = render({ selected: new Set([vocabId(0)]) });

    expect(screen.getByRole("checkbox", { name: /word 1/ })).toBeChecked();
    fireEvent.click(screen.getByRole("checkbox", { name: /word 2/ }));
    expect(props.onToggleSelected).toHaveBeenCalledWith(vocabId(1));
    expect(props.onOpenWord).not.toHaveBeenCalled();
  });

  it("cannot delete nothing", () => {
    render({ selected: new Set() });
    expect(screen.getByRole("button", { name: "احذف" })).toBeDisabled();
  });
});
