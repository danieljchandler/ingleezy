import { useMemo, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Loader2, Search, Shuffle, SlidersHorizontal, X, type LucideIcon } from "lucide-react";
import { useDiscoverVideos } from "@/hooks/useDiscoverVideos";
import { useDiscoverFeed } from "@/hooks/useDiscoverFeed";
import { useComprehensionMap } from "@/hooks/useComprehensionMap";
import { useAuth } from "@/hooks/useAuth";
import { usePageAiContext } from "@/contexts/AiAssistantContext";
import { useDialect } from "@/contexts/DialectContext";
import { AppShell } from "@/components/layout/AppShell";
import { EmptyState } from "@/components/layout/EmptyState";
import { PageHeader } from "@/components/layout/PageHeader";
import { PageCorner } from "@/components/shell/PageCorner";
import { ContentRequestBar } from "@/components/discover/ContentRequestBar";
import { DiscoverFilterSheet, videoCount, type DiscoverFilters } from "@/components/discover/DiscoverFilterSheet";
import { LoadError } from "@/components/discover/LoadError";
import { LeadVideo, VideoRow, type ShelfVideo } from "@/components/discover/VideoCards";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useInterfaceLanguage } from "@/hooks/useInterfaceLanguage";
import { isEnglishChrome } from "@/lib/interfaceLanguage";
import { PAGE_HINTS } from "@/lib/pageHints";
import { cn } from "@/lib/utils";

// Values are matched against DB columns; only the labels are Arabic.
const DIALECTS = [
  { value: "All", label: "الكل" },
  { value: "Gulf", label: "خليجي" },
  { value: "Egyptian", label: "مصري" },
  { value: "Yemeni", label: "يمني" },
  { value: "MSA", label: "فصحى" },
  { value: "Levantine", label: "شامي" },
  { value: "Maghrebi", label: "مغاربي" },
];
const DIFFICULTIES = [
  { value: "All", label: "الكل" },
  { value: "Beginner", label: "مبتدئ" },
  { value: "Intermediate", label: "متوسط" },
  { value: "Advanced", label: "متقدم" },
  { value: "Expert", label: "خبير" },
];
const labelIn = (options: typeof DIALECTS, value: string) => options.find((o) => o.value === value)?.label ?? value;

type Tab = "feed" | "browse";

/** An icon on the tabs' line, with a count on it when it has something to count. */
function IconButton({
  icon: Icon,
  label,
  count = 0,
  spin = false,
  ...props
}: { icon: LucideIcon; label: string; count?: number; spin?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      aria-label={label}
      className="relative grid h-11 w-11 place-items-center rounded-full text-foreground hover:bg-muted disabled:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      {...props}
    >
      <Icon className={cn("h-[22px] w-[22px]", spin && "animate-spin motion-reduce:animate-none")} aria-hidden />
      {count > 0 && (
        <span
          aria-hidden
          className="absolute end-0 top-0 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-primary px-1 text-[11px] font-bold leading-none tabular-nums text-primary-foreground"
        >
          {count}
        </span>
      )}
    </button>
  );
}

/**
 * Discover: the page opens on a video.
 *
 * Search, the filters and the request box used to stand between the title and
 * the first picture. Search and filters are two buttons on the tabs' line now,
 * and the request is the last row.
 */
const Discover = () => {
  const navigate = useNavigate();
  const { activeDialect } = useDialect();
  const { user, loading: authLoading } = useAuth();
  const [seed, setSeed] = useState(() => Math.floor(Date.now() / (15 * 60 * 1000)));
  const [search, setSearch] = useState("");
  const [searching, setSearching] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [chosen, setFilters] = useState<DiscoverFilters | null>(null);
  const filters = chosen ?? { dialect: activeDialect, difficulty: "All", justRight: false };
  const searchButton = useRef<HTMLSpanElement>(null);

  const feed = useDiscoverFeed(seed);
  const feedItems = feed.data?.items;

  // Until the learner picks a tab, it is their own picks if they have any. Not
  // a stored first value: the session is still unknown on the first render.
  const [picked, setPicked] = useState<Tab | null>(null);
  const feedIsEmpty = feedItems?.length === 0;
  const tab: Tab = picked ?? (user && !feedIsEmpty ? "feed" : "browse");

  const browse = useDiscoverVideos({
    dialect: filters.dialect === "All" ? undefined : filters.dialect,
    difficulty: filters.difficulty === "All" ? undefined : filters.difficulty,
    search: search.trim() || undefined,
  });

  // How much of each transcript the learner knows, from the decks already in
  // cache. Empty until enough words are saved for it to mean anything.
  const comprehension = useComprehensionMap(browse.data);
  const canJudge = comprehension.size > 0;

  const browseShelf = useMemo<ShelfVideo[] | undefined>(() => {
    const items = browse.data?.map((video) => {
      const c = comprehension.get(video.id);
      return { video, known: c && { share: c.coverage, band: c.band } };
    });
    // "Just right" is most of the words known. A clip nobody has measured is
    // left out rather than guessed at.
    return filters.justRight && canJudge ? items?.filter((i) => i.known && i.known.band !== "challenge") : items;
  }, [browse.data, comprehension, canJudge, filters.justRight]);

  const feedShelf = useMemo<ShelfVideo[] | undefined>(
    () => feedItems?.map((item) => ({ video: item.video, known: { share: item.comprehension }, reason: item.reason })),
    [feedItems],
  );

  const videos = tab === "feed" ? feedShelf : browseShelf;
  const query = tab === "feed" ? feed : browse;
  const failed = query.isError && !videos;
  const loading = !failed && (authLoading || !videos);

  // Left alone, the tabs set their own left-to-right on everything inside them.
  const { language } = useInterfaceLanguage();
  const dir = isEnglishChrome(language) ? "ltr" : "rtl";

  usePageAiContext(
    useMemo(
      () => ({
        kind: "page" as const,
        title: "Discover",
        summary: "The library of real English videos, with tap-to-translate subtitles. The learner is choosing one.",
        content: (videos ?? [])
          .slice(0, 12)
          .map(({ video }) => `- ${video.title}${video.cefr_level ? ` (${video.cefr_level})` : ""}`)
          .join("\n"),
      }),
      [videos],
    ),
  );

  const narrowed =
    Number(filters.dialect !== activeDialect) + Number(filters.difficulty !== "All") + Number(filters.justRight);
  // The learner's own picks are ranked, not filtered.
  const applied = tab === "browse" ? narrowed : 0;

  const open = (id: string) => navigate(`/discover/${id}`);
  const openSearch = () => {
    setSearching(true);
    setPicked("browse");
  };
  const closeSearch = () => {
    setSearching(false);
    setSearch("");
    // The field that had the focus is gone: give it back to what opened it.
    requestAnimationFrame(() => searchButton.current?.querySelector("button")?.focus());
  };

  const filterButton = (
    <IconButton
      icon={SlidersHorizontal}
      label={applied > 0 ? `تصفية، ${applied} مفعّلة` : "تصفية"}
      aria-haspopup="dialog"
      count={applied}
      onClick={() => setFiltersOpen(true)}
    />
  );

  const tally = !loading && !failed && videos && videos.length > 0 && (
    <p role="status" className="py-2 text-[13px] text-muted-foreground">
      {[
        videoCount(videos.length),
        filters.dialect === "All" ? "كل اللهجات" : labelIn(DIALECTS, filters.dialect),
        filters.difficulty !== "All" && labelIn(DIFFICULTIES, filters.difficulty),
        filters.justRight && "مناسب لي تماماً",
      ]
        .filter(Boolean)
        .join(" · ")}
    </p>
  );

  let shelf: ReactNode;
  if (failed) {
    shelf = (
      <LoadError
        title={tab === "feed" ? "تعذّر تحميل اختياراتك" : "تعذّر تحميل الفيديوهات"}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    );
  } else if (loading) {
    shelf = (
      <div role="status" aria-label="جارٍ التحميل" className="flex justify-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-hidden />
      </div>
    );
  } else if (!videos || videos.length === 0) {
    shelf =
      tab === "feed" ? (
        <EmptyState
          title="لا توجد اختيارات مخصصة بعد"
          body="شاهد بعض الفيديوهات واحفظ مفردات لتشغيل صفحتك المخصصة."
        />
      ) : filters.justRight ? (
        <EmptyState
          title="لا شيء في نطاقك المريح بعد"
          body="احفظ مزيداً من الكلمات، أو أوقف الفلتر لتتصفح كل شيء."
        />
      ) : (
        <EmptyState
          title="لم يتم العثور على فيديوهات"
          body={narrowed > 0 || search ? "جرّب كلمة أخرى أو فلاتر أقل." : "عد لاحقاً لمحتوى جديد"}
        />
      );
  } else {
    const card = { onOpen: open, showDialect: tab === "browse" && filters.dialect === "All" };
    // A search is a list of answers: no video leads it.
    const lead = searching ? undefined : videos[0];
    const beside = lead ? videos.slice(1, 4) : [];
    const rest = videos.slice(lead ? 4 : 0);
    shelf = (
      <>
        {lead && (
          <div className={cn(beside.length > 0 && "lg:grid lg:grid-cols-[1.5fr_1fr] lg:gap-8")}>
            <div className={cn(beside.length === 0 && "lg:max-w-3xl")}>
              <LeadVideo item={lead} {...card} />
            </div>
            {beside.length > 0 && (
              <div className="mt-2 lg:mt-0 lg:flex lg:flex-col">
                {beside.map((item) => (
                  <VideoRow key={item.video.id} item={item} beside {...card} />
                ))}
              </div>
            )}
          </div>
        )}
        {rest.length > 0 && (
          <div
            className={cn(
              "lg:grid lg:grid-cols-3 lg:gap-x-6 lg:gap-y-8 xl:grid-cols-4",
              lead ? "lg:mt-8 lg:border-t lg:border-border lg:pt-8" : "lg:pt-4",
            )}
          >
            {rest.map((item) => (
              <VideoRow key={item.video.id} item={item} {...card} />
            ))}
          </div>
        )}
        {tab === "feed" && feed.data?.coldStart && (
          <p className="mt-5 text-sm leading-6 text-muted-foreground">
            هذه اختيارات رائجة.{" "}
            <Link to="/placement" className="font-semibold text-foreground underline underline-offset-4">
              أكمل اختبار تحديد المستوى لتناسبك
            </Link>
          </p>
        )}
      </>
    );
  }

  return (
    <AppShell wide="full">
      <PageCorner />
      <Tabs dir={dir} value={tab} onValueChange={(value) => setPicked(value as Tab)} className="w-full">
        {searching ? (
          <>
            <h1 className="sr-only">اكتشف</h1>
            <div className="mt-2 flex items-center gap-1 rounded-2xl bg-card pe-1 ps-4 focus-within:ring-2 focus-within:ring-ring lg:max-w-2xl">
              <Search className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
              <input
                autoFocus
                type="text"
                enterKeyHint="search"
                aria-label="ابحث عن فيديوهات"
                placeholder="ابحث عن فيديوهات..."
                dir="auto"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => e.key === "Escape" && closeSearch()}
                className="h-14 min-w-0 flex-1 bg-transparent px-2 text-base text-foreground placeholder:text-muted-foreground focus:outline-none"
              />
              <IconButton icon={X} label="أغلق البحث" onClick={closeSearch} />
            </div>
            <div className="mt-1 flex min-h-11 items-center justify-between border-b border-border">
              <div>{tally}</div>
              {filterButton}
            </div>
          </>
        ) : (
          <>
            <PageHeader
              title="اكتشف"
              word="Watch"
              section="مقاطع"
              meta={labelIn(DIALECTS, activeDialect)}
              hint={PAGE_HINTS["discover"]}
              className="mb-4"
            />
            <div className="flex items-center justify-between gap-2">
              <TabsList>
                <TabsTrigger value="feed" disabled={!user}>
                  لك
                </TabsTrigger>
                <TabsTrigger value="browse">تصفح</TabsTrigger>
              </TabsList>
              <div className="-me-2 flex">
                {tab === "feed" && (
                  <IconButton
                    icon={Shuffle}
                    label="خلط"
                    spin={feed.isFetching}
                    disabled={feed.isFetching}
                    onClick={() => setSeed((s) => s + 1)}
                  />
                )}
                <span ref={searchButton}>
                  <IconButton icon={Search} label="ابحث" onClick={openSearch} />
                </span>
                {filterButton}
              </div>
            </div>
            {applied > 0 && tally}
          </>
        )}
        <TabsContent value={tab} className="mt-4 focus-visible:ring-0">
          {shelf}
        </TabsContent>
      </Tabs>

      {!loading && (
        <div className="mt-8 max-w-2xl border-t border-border">
          <ContentRequestBar />
        </div>
      )}

      <DiscoverFilterSheet
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        filters={filters}
        onFilters={(next) => {
          setFilters(next);
          setPicked("browse");
        }}
        homeDialect={activeDialect}
        dialects={DIALECTS}
        difficulties={DIFFICULTIES}
        canJudge={canJudge || filters.justRight}
        matching={browseShelf?.length}
        onShow={() => {
          setPicked("browse");
          setFiltersOpen(false);
        }}
      />
    </AppShell>
  );
};

export default Discover;
