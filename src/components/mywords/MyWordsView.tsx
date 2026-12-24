import { useEffect, useState, type ReactNode } from "react";
import {
  ArrowUpDown, Check, CheckSquare, Languages, Loader2, Pencil, Plus, Printer, Search, SlidersHorizontal, Upload, Wand2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import type { UserPhrase } from "@/hooks/useUserPhrases";
import type { UserVocabularyWord } from "@/hooks/useUserVocabulary";
import type { SavedSort } from "@/lib/savedWords";
import { cn } from "@/lib/utils";

/**
 * My Words, drawn: the words themselves on the first screen.
 *
 * The page used to open on a due card, a row of ways to add, the phrases and
 * up to five rows of filter chips, with the first word a screen and a half
 * down. Here phrases are a tab, the filters are one button (a column beside
 * the list from `lg`), and what can be done to a card is inside the card.
 *
 * It holds only what is open on screen. MyWords.tsx owns the data, the
 * filters, the selection and the dialogs.
 */
export interface FilterGroup {
  name: string;
  options: { key: string; label: string; count?: number }[];
  /** The labels are the learner's own words, so the English chrome leaves them alone. */
  verbatim?: boolean;
  value: string | null;
  onPick: (key: string | null) => void;
}

export type SavedTab = "words" | "phrases";

export interface MyWordsViewProps {
  tab: SavedTab;
  onTab: (tab: SavedTab) => void;

  words: UserVocabularyWord[];
  phrases: UserPhrase[];
  /** How many are saved before search and filters; undefined until that is known. */
  savedWords: number | undefined;
  savedPhrases: number | undefined;
  /** Cards due in the open tab. */
  due: number;
  onReview: () => void;

  dialect: string;
  mixAll: boolean;
  onMixAll: (all: boolean) => void;
  search: string;
  onSearch: (text: string) => void;
  sort: SavedSort;
  onSort: (sort: SavedSort) => void;
  filters: FilterGroup[];
  onClearFilters: () => void;
  /** Words with no family looked up yet; 0 hides the offer. */
  withoutFamily: number;
  findingFamilies: boolean;
  onFindFamilies: () => void;

  /** The ids ticked, or null while not selecting. */
  selected: ReadonlySet<string> | null;
  onSelecting: (on: boolean) => void;
  onToggleSelected: (id: string) => void;
  onSelectAll: () => void;
  onDeleteSelected: () => void;

  onOpenWord: (word: UserVocabularyWord) => void;
  onOpenPhrase: (phrase: UserPhrase) => void;

  onTypeWord: () => void;
  onSuggest: () => void;
  onFromText: () => void;
  onAnki: () => void;
  onPrint: () => void;

  /** Shown in place of a list that is loading, failed to load, or has nothing in it. */
  instead?: ReactNode;
}

/** Rows drawn at a time. Some learners have two thousand words. */
export const ROWS_PER_STEP = 100;

const SORT_LABELS: Record<SavedSort, string> = {
  newest: "الأحدث أولاً",
  alphabet: "أبجدياً",
  due: "الأقرب مراجعةً",
  hardest: "الأصعب أولاً",
};

export function MyWordsView(props: MyWordsViewProps) {
  const { tab, words, phrases, savedWords, savedPhrases, search, selected, filters, sort } = props;
  const [filterOpen, setFilterOpen] = useState(false);
  const [rows, setRows] = useState(ROWS_PER_STEP);

  const onWords = tab === "words";
  const list = onWords ? words : phrases;
  const elsewhere = onWords ? phrases.length : words.length;
  const searching = search.trim().length > 0;
  // Phrases have no source, state filter or tag, so only the dialect applies to them.
  const active = (props.mixAll ? 1 : 0) + (onWords ? filters.filter((group) => group.value !== null).length : 0);

  // A new question starts from the top of its answer.
  const question = JSON.stringify([tab, search, sort, props.mixAll, filters.map((group) => group.value)]);
  useEffect(() => setRows(ROWS_PER_STEP), [question]);

  const filterPanel = <Filters {...props} />;

  return (
    <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-x-10">
      <aside className="lg:space-y-6">
        {props.due > 0 && <DueLine due={props.due} onReview={props.onReview} />}
        <div className="hidden space-y-6 lg:block">
          {filterPanel}
          {active > 0 && (
            <button type="button" onClick={props.onClearFilters} className="min-h-11 text-sm font-semibold underline underline-offset-4">
              امسح التصفية
            </button>
          )}
        </div>
      </aside>

      <div className="min-w-0">
        <div className="lg:flex lg:items-end lg:gap-8 lg:border-b lg:border-foreground/60">
          <div className="flex gap-6 border-b border-foreground/60 lg:border-b-0" role="group" aria-label="اعرض">
            <TabButton label="الكلمات" count={searching && savedWords !== undefined ? words.length : savedWords} on={onWords} onClick={() => props.onTab("words")} />
            <TabButton label="العبارات" count={searching && savedPhrases !== undefined ? phrases.length : savedPhrases} on={!onWords} onClick={() => props.onTab("phrases")} />
          </div>

          {selected && onWords ? (
            <SelectBar {...props} selected={selected} />
          ) : (
            <div className="mt-3 flex flex-1 gap-2 lg:mb-2 lg:mt-0">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute start-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input
                  type="search"
                  value={search}
                  onChange={(event) => props.onSearch(event.target.value)}
                  placeholder="ابحث"
                  aria-label="ابحث في كلماتك وعباراتك"
                  className="h-12 px-11"
                  // An empty box follows the page, so the prompt sits beside the icon.
                  dir={search ? "auto" : undefined}
                />
              </div>
              <button
                type="button"
                onClick={() => setFilterOpen(true)}
                aria-label={active > 0 ? `التصفية، ${active} مفعّلة` : "التصفية"}
                className="relative grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-card lg:hidden"
              >
                <SlidersHorizontal className="h-5 w-5" aria-hidden />
                {active > 0 && (
                  <span className="absolute -end-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1 text-xs font-semibold text-accent-foreground">
                    {active}
                  </span>
                )}
              </button>
              <AddMenu {...props} canSelect={onWords && words.length > 0} />
            </div>
          )}
        </div>

        {props.instead ? (
          props.instead
        ) : list.length === 0 ? (
          <div role="status" className="py-12 text-center text-[15px] text-muted-foreground">
            <p>{searching ? `لا شيء هنا يطابق «${search.trim()}».` : "لا كلمات تطابق هذه التصفية."}</p>
            {searching && elsewhere > 0 ? (
              <button
                type="button"
                onClick={() => props.onTab(onWords ? "phrases" : "words")}
                className="mt-1 min-h-11 font-semibold text-foreground underline underline-offset-4"
              >
                {onWords ? `أظهر العبارات المطابقة (${elsewhere})` : `أظهر الكلمات المطابقة (${elsewhere})`}
              </button>
            ) : (
              active > 0 && (
                <button
                  type="button"
                  onClick={props.onClearFilters}
                  className="mt-1 min-h-11 font-semibold text-foreground underline underline-offset-4"
                >
                  أظهر الكل
                </button>
              )
            )}
          </div>
        ) : (
          <>
            {onWords && !selected && (
              <div className="flex justify-end">
                <SortMenu sort={sort} onSort={props.onSort} />
              </div>
            )}
            <ul
              aria-label={onWords ? "الكلمات" : "العبارات"}
              className={cn("xl:grid xl:grid-cols-2 xl:gap-x-10", !(onWords && !selected) && "mt-2")}
            >
              {onWords
                ? words.slice(0, rows).map((word) =>
                    selected ? (
                      <TickRow key={word.id} word={word} on={selected.has(word.id)} onToggle={() => props.onToggleSelected(word.id)} />
                    ) : (
                      <CardRow key={word.id} english={word.word_english} arabic={word.word_arabic} onOpen={() => props.onOpenWord(word)} />
                    ),
                  )
                : phrases.slice(0, rows).map((phrase) => (
                    <CardRow key={phrase.id} english={phrase.phrase_english} arabic={phrase.phrase_arabic} onOpen={() => props.onOpenPhrase(phrase)} />
                  ))}
            </ul>
            {list.length > rows && (
              <Button variant="outline" className="mt-5 w-full" onClick={() => setRows((n) => n + ROWS_PER_STEP)}>
                {`أظهر المزيد (${list.length - rows})`}
              </Button>
            )}
          </>
        )}
      </div>

      <Sheet open={filterOpen} onOpenChange={setFilterOpen}>
        <SheetContent side="bottom" className="flex max-h-[85dvh] flex-col p-0 lg:hidden rtl:[&>button.absolute]:left-4 rtl:[&>button.absolute]:right-auto">
          <SheetTitle className="px-5 pt-5 text-xl font-semibold leading-8">التصفية</SheetTitle>
          <SheetDescription className="sr-only">اختر ما يظهر في القائمة</SheetDescription>
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5">{filterPanel}</div>
          <div className="flex gap-2 border-t border-border px-5 pb-[calc(env(safe-area-inset-bottom)+1rem)] pt-3">
            <Button className="flex-1" onClick={() => setFilterOpen(false)}>{`أظهر النتائج (${list.length})`}</Button>
            <Button variant="outline" onClick={props.onClearFilters}>امسح</Button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

/** What is due, on one line. The one red block on the page. */
function DueLine({ due, onReview }: { due: number; onReview: () => void }) {
  return (
    <section
      aria-label="المراجعة"
      className="mb-3 flex items-center gap-3 rounded-3xl bg-accent py-2.5 pe-2.5 ps-5 text-accent-foreground lg:mb-0 lg:flex-wrap lg:p-4"
    >
      <span className="font-display text-4xl font-bold leading-[52px] tabular-nums">{due}</span>
      <span className="flex-1 text-[15px] font-semibold leading-6">مستحقة للمراجعة</span>
      <button
        type="button"
        onClick={onReview}
        aria-label={`راجع ${due} مستحقة`}
        className="min-h-12 rounded-2xl bg-accent-foreground px-6 font-semibold text-white transition-transform active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-foreground focus-visible:ring-offset-2 focus-visible:ring-offset-accent lg:w-full"
      >
        راجع
      </button>
    </section>
  );
}

function TabButton({ label, count, on, onClick }: { label: string; count: number | undefined; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "-mb-px flex min-h-12 items-baseline gap-1.5 whitespace-nowrap border-b-4 pb-1.5 pt-2 transition-colors",
        on ? "border-accent text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
      )}
    >
      <span className="text-lg font-semibold leading-7">{label}</span>{" "}
      {/* A 0 before the list has loaded would say the words are gone. */}
      {count !== undefined && <span className="text-[13px] tabular-nums text-muted-foreground">{count}</span>}
    </button>
  );
}

const ROW =
  "flex min-h-14 w-full items-center justify-between gap-4 py-2 text-start transition-colors hover:bg-foreground/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

function Pair({ english, arabic }: { english: string; arabic: string }) {
  return (
    <>
      <span data-no-translate className="min-w-0 flex-1 text-[15px] leading-6 text-muted-foreground"><bdi>{arabic}</bdi></span>{" "}
      <span data-no-translate dir="ltr" lang="en" className="max-w-[62%] break-words font-english text-lg font-semibold leading-7">
        {english || "…"}
      </span>
    </>
  );
}

function CardRow({ english, arabic, onOpen }: { english: string; arabic: string; onOpen: () => void }) {
  return (
    <li className="border-b border-border">
      <button type="button" onClick={onOpen} className={ROW}>
        <Pair english={english} arabic={arabic} />
      </button>
    </li>
  );
}

function TickRow({ word, on, onToggle }: { word: UserVocabularyWord; on: boolean; onToggle: () => void }) {
  return (
    <li className="border-b border-border">
      <button type="button" role="checkbox" aria-checked={on} onClick={onToggle} className={ROW}>
        <span
          aria-hidden
          className={cn(
            "grid h-6 w-6 shrink-0 place-items-center rounded-md border-[1.5px] border-foreground/70",
            on && "border-primary bg-primary text-primary-foreground",
          )}
        >
          {on && <Check className="h-4 w-4" strokeWidth={3} />}
        </span>
        <Pair english={word.word_english} arabic={word.word_arabic} />
      </button>
    </li>
  );
}

function SelectBar({
  selected, words, onSelectAll, onDeleteSelected, onSelecting,
}: MyWordsViewProps & { selected: ReadonlySet<string> }) {
  return (
    <div className="mt-3 flex min-h-12 flex-1 flex-wrap items-center gap-2 lg:mb-2 lg:mt-0">
      <span className="text-[15px] font-semibold">{`المحدد: ${selected.size}`}</span>
      <button type="button" onClick={onSelectAll} className="min-h-11 px-1 text-sm underline underline-offset-4">
        {`حدد الكل (${words.length})`}
      </button>
      <span className="flex-1" />
      <Button variant="destructive" className="h-11 px-4" disabled={selected.size === 0} onClick={onDeleteSelected}>احذف</Button>
      <Button variant="outline" className="h-11 px-4" onClick={() => onSelecting(false)}>تم</Button>
    </div>
  );
}

const MENU_ITEM = "min-h-11 gap-2.5 text-[15px]";

function AddMenu({
  canSelect, onTypeWord, onSuggest, onFromText, onAnki, onPrint, onSelecting,
}: MyWordsViewProps & { canSelect: boolean }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="أضف كلمات وخيارات أخرى"
          className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-primary text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          <Plus className="h-5 w-5" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuItem onSelect={onTypeWord} className={MENU_ITEM}><Pencil className="h-4 w-4" />اكتب كلمة</DropdownMenuItem>
        <DropdownMenuItem onSelect={onSuggest} className={MENU_ITEM}><Wand2 className="h-4 w-4" />اقتراحات الذكاء الاصطناعي</DropdownMenuItem>
        <DropdownMenuItem onSelect={onFromText} className={MENU_ITEM}><Languages className="h-4 w-4" />أضف من نص</DropdownMenuItem>
        <DropdownMenuItem onSelect={onAnki} className={MENU_ITEM}><Upload className="h-4 w-4" />استيراد من Anki</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onPrint} className={MENU_ITEM}><Printer className="h-4 w-4" />اطبع ورقة تدريب</DropdownMenuItem>
        {canSelect && (
          <DropdownMenuItem onSelect={() => onSelecting(true)} className={MENU_ITEM}>
            <CheckSquare className="h-4 w-4" />حدد عدة كلمات
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SortMenu({ sort, onSort }: { sort: SavedSort; onSort: (sort: SavedSort) => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`الترتيب: ${SORT_LABELS[sort]}`}
          className="flex min-h-11 items-center gap-1.5 text-[13px] text-muted-foreground hover:text-foreground"
        >
          <ArrowUpDown className="h-3.5 w-3.5" aria-hidden />
          <span>{SORT_LABELS[sort]}</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        {(Object.keys(SORT_LABELS) as SavedSort[]).map((key) => (
          <DropdownMenuItem key={key} onSelect={() => onSort(key)} className={cn(MENU_ITEM, "justify-between")}>
            <span>{SORT_LABELS[key]}</span>
            {key === sort && <Check className="h-4 w-4" aria-label="الترتيب الحالي" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Filters({
  tab, dialect, mixAll, onMixAll, filters, withoutFamily, findingFamilies, onFindFamilies,
}: MyWordsViewProps) {
  return (
    <>
      <ChipGroup name="اللهجة">
        <Chip on={!mixAll} onClick={() => onMixAll(false)}>{dialect}</Chip>
        <Chip on={mixAll} onClick={() => onMixAll(true)}>كل اللهجات</Chip>
      </ChipGroup>
      {tab === "words" &&
        filters.map((group) => (
          <ChipGroup key={group.name} name={group.name}>
            {group.options.map((option) => (
              <Chip
                key={option.key}
                on={group.value === option.key}
                onClick={() => group.onPick(group.value === option.key ? null : option.key)}
              >
                <bdi data-no-translate={group.verbatim || undefined}>{option.label}</bdi>
                {option.count !== undefined && <span className="tabular-nums opacity-75">{option.count}</span>}
              </Chip>
            ))}
          </ChipGroup>
        ))}
      {/* The only part of the page that spends the day's allowance, so it never runs on its own. */}
      {tab === "words" && withoutFamily > 0 && (
        <button
          type="button"
          onClick={onFindFamilies}
          disabled={findingFamilies}
          className="inline-flex min-h-11 items-center gap-2 text-start text-sm underline underline-offset-4 disabled:no-underline"
        >
          {findingFamilies && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          {findingFamilies ? "جارٍ البحث عن العائلات…" : `ابحث عن عائلات لـ${withoutFamily} كلمة`}
        </button>
      )}
    </>
  );
}

function ChipGroup({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={name}>
      <p aria-hidden className="mb-2 text-[13px] font-semibold text-muted-foreground">{name}</p>
      <div className="flex max-h-60 flex-wrap gap-2 overflow-y-auto pb-1">{children}</div>
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "flex min-h-11 max-w-full items-center gap-1.5 rounded-full border px-4 text-sm transition-colors",
        on ? "border-primary bg-primary text-primary-foreground" : "border-border text-foreground hover:border-foreground/50",
      )}
    >
      {children}
    </button>
  );
}
