import { useMemo, useState, lazy, Suspense } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { BookOpen } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/AppShell";
import { EmptyState } from "@/components/layout/EmptyState";
import { PageHeader } from "@/components/layout/PageHeader";
import { GenerateImageDialog } from "@/components/mywords/GenerateImageDialog";
import { MyWordsView, type FilterGroup, type SavedTab } from "@/components/mywords/MyWordsView";
import { SavedCardDialog, type SavedCard } from "@/components/mywords/SavedCardDialog";
import { SuggestFlashcardsDialog } from "@/components/mywords/SuggestFlashcardsDialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DIALECT_LABELS } from "@/config";
import { usePageAiContext } from "@/contexts/AiAssistantContext";
import { useDialect } from "@/contexts/DialectContext";
import { useAuth } from "@/hooks/useAuth";
import { useRootFamilyPrefs } from "@/hooks/useRootFamilyPrefs";
import {
  useDeleteUserPhrase, useRestoreUserPhrase, useUserPhrases, useUserPhrasesDueCount,
} from "@/hooks/useUserPhrases";
import {
  useDeleteUserVocabulary, useRestoreUserVocabulary, useUserVocabulary, useUserVocabularyDueCount, type UserVocabularyWord,
} from "@/hooks/useUserVocabulary";
import { supabase } from "@/integrations/supabase/client";
import { showCapToastIfLimited } from "@/lib/handleCapResponse";
import { PAGE_HINTS } from "@/lib/pageHints";
import { hasState, matchesSearch, sortSaved, type CardState, type SavedSort } from "@/lib/savedWords";
import { arCount } from "@/lib/strings";
import { buildWordFamilies, familyKey } from "@/lib/wordFamily";

// Lazy + mounted only while open: keeps the heavy Anki parsers (sql.js, fflate)
// out of the My Words chunk until the user actually opens the import dialog.
const ImportFromAnkiDialog = lazy(() =>
  import("@/components/mywords/ImportFromAnkiDialog").then((m) => ({ default: m.ImportFromAnkiDialog })),
);

/** Where a word was saved, by name. A source without one shows as it is stored. */
const SOURCE_NAMES: Record<string, string> = {
  transcription: "الفيديوهات",
  listen: "البودكاست",
  podcast: "البودكاست",
  "souq-news": "أخبار السوق",
  "reading-practice": "القراءة",
  "daily-story": "القصص",
  discover: "اكتشف",
  "tutor-upload": "دروس المعلّم",
  "free-chat": "المحادثة",
  "how-do-i-say": "كيف أقول",
  "everyday-phrases": "عبارات كل يوم",
  "known-words": "كلمات تعرفها",
  manual: "أضفتها بنفسك",
  anki_import: "Anki",
};
const sourceName = (source: string) => SOURCE_NAMES[source] ?? source;

/** Stands for every source but Anki, in the source filter. */
const FROM_APP = "app";

const STATES: { key: CardState; label: string }[] = [
  { key: "due", label: "مستحقة" },
  { key: "new", label: "جديدة" },
  { key: "hard", label: "صعبة" },
  { key: "known", label: "راسخة" },
];

/** How often each value comes up, commonest first. */
function tally(values: Iterable<string>): { key: string; label: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].map(([key, count]) => ({ key, label: key, count })).sort((a, b) => b.count - a.count);
}

/**
 * كلماتي: everything the learner saved, words and phrases.
 *
 * This page owns the data, the filters and the dialogs; MyWordsView draws it.
 * The whole list is in memory, so searching, filtering and sorting never ask
 * the server for anything.
 */
const MyWords = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { activeDialect } = useDialect();
  const { isAuthenticated, loading: authLoading } = useAuth();
  const [mixAll, setMixAll] = useState(false);

  const words = useUserVocabulary(mixAll);
  const phrases = useUserPhrases(mixAll);
  const { data: wordStats } = useUserVocabularyDueCount(mixAll);
  // The phrase session reviews one dialect, so its count is for that one too.
  const { data: phraseStats } = useUserPhrasesDueCount();
  const deleteWord = useDeleteUserVocabulary();
  const restoreWords = useRestoreUserVocabulary();
  const deletePhrase = useDeleteUserPhrase();
  const restorePhrase = useRestoreUserPhrase();
  const { enabled: familiesEnabled } = useRootFamilyPrefs();

  const [tab, setTab] = useState<SavedTab>("words");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SavedSort>("newest");
  const [stateFilter, setStateFilter] = useState<CardState | null>(null);
  const [sourceFilter, setSourceFilter] = useState<string | null>(null);
  const [deckFilter, setDeckFilter] = useState<string | null>(null);
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [familyFilter, setFamilyFilter] = useState<string | null>(null);

  // By kind and id, so an edit saved in the dialog shows in it.
  const [openCard, setOpenCard] = useState<{ kind: SavedCard["kind"]; id?: string } | null>(null);
  const [imageDialogWord, setImageDialogWord] = useState<UserVocabularyWord | null>(null);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [ankiOpen, setAnkiOpen] = useState(false);
  const [confirmBackfill, setConfirmBackfill] = useState(false);
  const [backfilling, setBackfilling] = useState(false);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string> | null>(null);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

  /**
   * The groups worth showing. One with a single option filters nothing, except
   * a deck or a tag, which split the list from the cards that have none.
   */
  const { filters, withoutFamily } = useMemo(() => {
    const all = words.data ?? [];
    const groups: FilterGroup[] = [];

    const states = STATES.map((state) => ({ ...state, count: all.filter((word) => hasState(word, state.key)).length }));
    groups.push({
      name: "الحالة",
      options: states.filter((state) => state.count > 0),
      value: stateFilter,
      onPick: (key) => setStateFilter(key as CardState | null),
    });

    const sources = tally(all.map((word) => word.source || "other")).map((option) => ({ ...option, label: sourceName(option.key) }));
    const anki = sources.find((option) => option.key === "anki_import");
    // With an import on board, "everything I saved here" is a question too.
    if (anki && sources.length > 2) {
      sources.unshift({ key: FROM_APP, label: "كل ما حفظته في التطبيق", count: all.length - anki.count });
    }
    if (sources.length > 1) groups.push({ name: "المصدر", options: sources, value: sourceFilter, onPick: setSourceFilter });

    const decks = tally(all.flatMap((word) => word.deck_name ?? []));
    if (decks.length > 0) groups.push({ name: "المجموعات", options: decks, verbatim: true, value: deckFilter, onPick: setDeckFilter });

    const tags = tally(all.flatMap((word) => word.tags ?? [])).map((option) => ({ ...option, label: `#${option.key}` }));
    if (tags.length > 0) groups.push({ name: "الوسوم", options: tags, verbatim: true, value: tagFilter, onPick: setTagFilter });

    // Families of one are dropped: a single word is not a pattern, and they
    // would bury the real families under chips that each find one card.
    const families = familiesEnabled ? buildWordFamilies(all, { minSize: 2 }) : [];
    if (families.length > 0) {
      groups.push({
        name: "عائلات الكلمات",
        options: families.map((family) => ({ key: family.key, label: family.display, count: family.words.length })),
        verbatim: true,
        value: familyFilter,
        onPick: setFamilyFilter,
      });
    }

    return {
      filters: groups.filter((group) => group.options.length > 0),
      // `null` means nobody has looked yet; '' means we looked and found none.
      // The multi-word check reads the English, because that is what the
      // lookup derives from, and a phrase has no family of its own.
      withoutFamily: familiesEnabled
        ? all.filter((word) => word.word_family === null && !/\s/.test(word.word_english ?? "")).length
        : 0,
    };
  }, [words.data, stateFilter, sourceFilter, deckFilter, tagFilter, familyFilter, familiesEnabled]);

  const shownWords = useMemo(() => {
    const matching = (words.data ?? []).filter((word) => {
      if (stateFilter && !hasState(word, stateFilter)) return false;
      if (sourceFilter === FROM_APP ? word.source === "anki_import" : sourceFilter && (word.source || "other") !== sourceFilter) return false;
      if (deckFilter && word.deck_name !== deckFilter) return false;
      if (tagFilter && !word.tags?.includes(tagFilter)) return false;
      if (familyFilter && familyKey(word.word_family) !== familyFilter) return false;
      return matchesSearch(search, [word.word_english, word.word_arabic, ...(word.tags ?? [])]);
    });
    return sortSaved(matching, sort);
  }, [words.data, stateFilter, sourceFilter, deckFilter, tagFilter, familyFilter, search, sort]);

  const shownPhrases = useMemo(
    () => (phrases.data ?? []).filter((phrase) => matchesSearch(search, [phrase.phrase_english, phrase.phrase_arabic])),
    [phrases.data, search],
  );

  usePageAiContext(
    useMemo(
      () => ({
        kind: "page" as const,
        title: "My Words",
        summary: "The learner's own saved English words and phrases, with their Arabic meanings.",
        content: shownWords.slice(0, 25).map((word) => `${word.word_english} = ${word.word_arabic}`).join("; "),
      }),
      [shownWords],
    ),
  );

  const card = useMemo<SavedCard | null>(() => {
    if (!openCard) return null;
    if (openCard.kind === "new") return { kind: "new" };
    if (openCard.kind === "word") {
      const row = words.data?.find((word) => word.id === openCard.id);
      return row ? { kind: "word", row } : null;
    }
    const row = phrases.data?.find((phrase) => phrase.id === openCard.id);
    return row ? { kind: "phrase", row } : null;
  }, [openCard, words.data, phrases.data]);

  const clearFilters = () => {
    setMixAll(false);
    setStateFilter(null);
    setSourceFilter(null);
    setDeckFilter(null);
    setTagFilter(null);
    setFamilyFilter(null);
  };

  /**
   * Look up the roots of words that have none.
   *
   * One call covers up to 120 words; the button stays until there are none
   * left, so a large imported deck is caught up in a few deliberate presses
   * rather than one silent unbounded run.
   */
  const findRoots = async () => {
    setBackfilling(true);
    try {
      const { data, error } = await supabase.functions.invoke("enrich-word-roots", {
        // The count on the button comes from the list on screen, which is
        // scoped to the active dialect unless "All dialects" is on. The run has
        // to be scoped the same way or the number never goes down.
        body: mixAll ? {} : { dialect: activeDialect },
      });
      if (showCapToastIfLimited(error, data)) return;
      if (error) throw error;

      const found = Number((data as { resolved?: number } | null)?.resolved ?? 0);
      toast.success(
        found > 0
          ? `وجدنا عائلات لـ${found} ${found === 1 ? "كلمة" : "كلمات"}`
          : "لم نجد عائلات جديدة في هذه الدفعة",
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["user-vocabulary"] }),
        queryClient.invalidateQueries({ queryKey: ["root-index"] }),
      ]);
    } catch {
      toast.error("تعذّر البحث عن العائلات الآن");
    } finally {
      setBackfilling(false);
    }
  };

  /** Delete at once, and offer the way back: the row in hand is the whole card, schedule and all. */
  const handleDelete = async (target: Exclude<SavedCard, { kind: "new" }>) => {
    const isWord = target.kind === "word";
    const undo = async () => {
      try {
        await (isWord ? restoreWords.mutateAsync([target.row]) : restorePhrase.mutateAsync(target.row));
        toast.success("عادت البطاقة كما كانت");
      } catch {
        toast.error("تعذّرت إعادة البطاقة");
      }
    };
    try {
      await (isWord ? deleteWord : deletePhrase).mutateAsync(target.row.id);
      setOpenCard(null);
      toast.success(isWord ? "حُذفت الكلمة" : "حُذفت العبارة", {
        duration: 8000,
        action: { label: "تراجع", onClick: () => void undo() },
      });
    } catch {
      toast.error(isWord ? "تعذّر حذف الكلمة" : "تعذّر حذف العبارة");
    }
  };

  const toggleSelected = (id: string) =>
    setSelectedIds((now) => {
      const next = new Set(now);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const handleBulkDelete = async () => {
    const ids = [...(selectedIds ?? [])];
    if (ids.length === 0) return;
    setBulkDeleting(true);
    try {
      // Delete in chunks of 200 to keep URL length sane
      const CHUNK = 200;
      for (let i = 0; i < ids.length; i += CHUNK) {
        const slice = ids.slice(i, i + CHUNK);
        const { error } = await supabase.from("user_vocabulary").delete().in("id", slice);
        if (error) throw error;
      }
      toast.success(
        arCount(ids.length, {
          one: "حُذفت بطاقة واحدة",
          two: "حُذفت بطاقتان",
          few: "بطاقات محذوفة",
          many: "بطاقة محذوفة",
        }),
      );
      setSelectedIds(null);
    } catch (err) {
      console.error("[mywords] bulk delete error", err);
      toast.error("تعذّر حذف كل البطاقات المحددة");
    } finally {
      // Also after a failure: the batches before it are gone, and the list must say so.
      for (const queryKey of [["user-vocabulary"], ["user-vocabulary-due"], ["srs-stats"]]) {
        void queryClient.invalidateQueries({ queryKey });
      }
      setBulkDeleting(false);
      setConfirmBulkDelete(false);
    }
  };

  const header = (
    <PageHeader
      title="كلماتي"
      word="My words"
      section="كلمات وقواعد"
      meta={mixAll ? "كل اللهجات" : DIALECT_LABELS[activeDialect]}
      hint={PAGE_HINTS["my-words"]}
      className="mb-4"
    />
  );

  if (!authLoading && !isAuthenticated) {
    return (
      <AppShell>
        {header}
        <EmptyState
          icon={BookOpen}
          title="سجّل الدخول لعرض كلماتك"
          body="احفظ كلمات إنجليزية من الدروس والمقاطع، وراجعها ببطاقات متباعدة."
          action={<Button onClick={() => navigate("/auth")}>تسجيل الدخول</Button>}
        />
      </AppShell>
    );
  }

  const list = tab === "words" ? words : phrases;
  const instead = authLoading || list.isLoading ? (
    <div role="status" aria-label="جارٍ التحميل" className="mt-4 space-y-3">
      {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-12 w-full" />)}
    </div>
  ) : list.isError ? (
    <EmptyState
      title={tab === "words" ? "تعذّر تحميل كلماتك" : "تعذّر تحميل عباراتك"}
      body="كلماتك محفوظة. تحقّق من الاتصال وحاول مرة أخرى."
      action={<Button onClick={() => void list.refetch()}>أعد المحاولة</Button>}
    />
  ) : list.data?.length === 0 ? (
    tab === "words" ? (
      <EmptyState
        icon={BookOpen}
        title="لا كلمات محفوظة بعد"
        body="ابدأ درساً أو شاهد مقطعاً في اكتشف — المس أي كلمة إنجليزية لتحفظها هنا، ثم راجعها بالبطاقات."
        action={
          <div className="flex w-full max-w-sm flex-col gap-3 sm:flex-row">
            <Button className="h-11 flex-1" onClick={() => navigate("/learn")}>ابدأ درساً</Button>
            <Button variant="outline" className="h-11 flex-1" onClick={() => navigate("/discover")}>تصفح اكتشف</Button>
          </div>
        }
      />
    ) : (
      <EmptyState
        title="لا عبارات محفوظة بعد"
        body="احفظ عبارات من «كيف أقول…؟» لتتدرب عليها هنا."
        action={<Button onClick={() => navigate("/how-do-i-say")}>كيف أقول…؟</Button>}
      />
    )
  ) : undefined;

  return (
    <AppShell wide>
      {header}
      <MyWordsView
        tab={tab}
        onTab={(next) => {
          setTab(next);
          setSelectedIds(null);
        }}
        words={shownWords}
        phrases={shownPhrases}
        savedWords={words.data?.length}
        savedPhrases={phrases.data?.length}
        due={(tab === "words" ? wordStats?.dueCount : phraseStats?.dueCount) ?? 0}
        onReview={() => {
          if (tab === "phrases") navigate("/review/my-phrases");
          // The count is across every dialect when they are mixed, so the deck has to be told.
          else navigate(mixAll ? "/review/my-words?mixed=1" : "/review/my-words");
        }}
        dialect={DIALECT_LABELS[activeDialect]}
        mixAll={mixAll}
        onMixAll={setMixAll}
        search={search}
        onSearch={setSearch}
        sort={sort}
        onSort={setSort}
        filters={filters}
        onClearFilters={clearFilters}
        withoutFamily={withoutFamily}
        findingFamilies={backfilling}
        onFindFamilies={() => setConfirmBackfill(true)}
        selected={selectedIds}
        onSelecting={(on) => setSelectedIds(on ? new Set() : null)}
        onToggleSelected={toggleSelected}
        onSelectAll={() => setSelectedIds(new Set(shownWords.map((word) => word.id)))}
        onDeleteSelected={() => setConfirmBulkDelete(true)}
        onOpenWord={(word) => setOpenCard({ kind: "word", id: word.id })}
        onOpenPhrase={(phrase) => setOpenCard({ kind: "phrase", id: phrase.id })}
        onTypeWord={() => setOpenCard({ kind: "new" })}
        onSuggest={() => setSuggestOpen(true)}
        onFromText={() => navigate("/translate")}
        onAnki={() => setAnkiOpen(true)}
        onPrint={() => navigate("/print/worksheet")}
        instead={instead}
      />

      <SavedCardDialog
        card={card}
        onClose={() => setOpenCard(null)}
        onDelete={(target) => void handleDelete(target)}
        onPicture={(word) => {
          setOpenCard(null);
          setImageDialogWord(word);
        }}
        onFamily={(key) => {
          setOpenCard(null);
          setFamilyFilter(key);
        }}
        sourceName={sourceName}
      />

      <AlertDialog open={confirmBackfill} onOpenChange={setConfirmBackfill}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>هل تريد البحث عن عائلات كلماتك؟</AlertDialogTitle>
            <AlertDialogDescription>
              يسأل هذا الإجراء الذكاء الاصطناعي عن عائلة الكلمة لما يصل إلى 120 كلمة ليست لها عائلة بعد،
              ويستهلك جزءاً من حصتك اليومية. ويُسأل عن كل كلمة مرة واحدة فقط.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={backfilling}>إلغاء</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); setConfirmBackfill(false); findRoots(); }}
              disabled={backfilling}
            >ابحث عن العائلات</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmBulkDelete} onOpenChange={setConfirmBulkDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{`هل تريد حذف البطاقات المحددة (${selectedIds?.size ?? 0})؟`}</AlertDialogTitle>
            <AlertDialogDescription>
              هذا يحذف الكلمات المختارة وتقدّم مراجعتها نهائياً. لا يمكن التراجع عن ذلك.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={bulkDeleting}>إلغاء</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); void handleBulkDelete(); }}
              disabled={bulkDeleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {bulkDeleting ? "جارٍ الحذف…" : "احذفها"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Image generation dialog */}
      <GenerateImageDialog
        word={imageDialogWord}
        open={!!imageDialogWord}
        onOpenChange={(open) => { if (!open) setImageDialogWord(null); }}
        onImageSaved={async (wordId, imageUrl) => {
          const { error } = await supabase
            .from("user_vocabulary")
            .update({ image_url: imageUrl })
            .eq("id", wordId);
          if (error) {
            toast.error("تعذّر حفظ الصورة");
            return;
          }
          queryClient.invalidateQueries({ queryKey: ["user-vocabulary"] });
          queryClient.invalidateQueries({ queryKey: ["user-vocabulary-due"] });
        }}
      />

      <SuggestFlashcardsDialog open={suggestOpen} onOpenChange={setSuggestOpen} />
      {ankiOpen && (
        <Suspense fallback={null}>
          <ImportFromAnkiDialog open={ankiOpen} onOpenChange={setAnkiOpen} />
        </Suspense>
      )}
    </AppShell>
  );
};

export default MyWords;
