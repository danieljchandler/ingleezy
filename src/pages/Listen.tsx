import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Loader2, Play } from "lucide-react";
import { toast } from "sonner";
import { LoadError } from "@/components/discover/LoadError";
import { AppShell } from "@/components/layout/AppShell";
import { EmptyState } from "@/components/layout/EmptyState";
import { PageHeader } from "@/components/layout/PageHeader";
import { PageCorner } from "@/components/shell/PageCorner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useDialect } from "@/contexts/DialectContext";
import { getTopicCategories } from "@/data/listenTopics";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useInterfaceLanguage } from "@/hooks/useInterfaceLanguage";
import {
  useGenerateListenEpisode, useListenEpisodes,
  type ListenAudioMode, type ListenEpisode, type ListenFormat, type ListenLength,
} from "@/hooks/useListen";
import { arabicMessage } from "@/lib/arabicMessage";
import { isEnglishChrome } from "@/lib/interfaceLanguage";
import { FORMAT_META, LENGTH_META } from "@/lib/listenLabels";
import { cn } from "@/lib/utils";
import { dialectName } from "@/lib/watch";

const AUDIO_META: Record<ListenAudioMode, { label: string; blurb: string }> = {
  on_demand: { label: "اضغط لتسمع", blurb: "سريع. شغّل أي سطر متى شئت." },
  full: { label: "سرد كامل", blurb: "تسجيل واحد من البداية إلى النهاية. يستغرق دقيقة." },
};

/** One of a few answers: the chosen one is filled, so it reads without the colour alone. */
function Choice({
  active, title, sub, onClick, className,
}: { active: boolean; title: string; sub?: string; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "min-h-16 rounded-[20px] px-4 py-3 text-start transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        active ? "bg-primary text-primary-foreground" : "bg-card text-foreground hover:bg-muted",
        className,
      )}
    >
      <span className="block text-[15px] font-semibold leading-6">{title}</span>
      {sub && (
        <span className={cn("block text-[13px] leading-5", active ? "text-primary-foreground/80" : "text-muted-foreground")}>
          {sub}
        </span>
      )}
    </button>
  );
}

function EpisodeRow({ episode }: { episode: ListenEpisode }) {
  return (
    <Link
      to={`/listen/${episode.id}`}
      className="flex min-h-[68px] flex-col gap-1 border-b border-border py-4 text-foreground no-underline transition-colors hover:border-foreground/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <h2 dir="auto" className="font-english text-lg font-semibold leading-7">
        {episode.title}
      </h2>
      {episode.summary && <p className="line-clamp-2 text-[15px] leading-7 text-muted-foreground">{episode.summary}</p>}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] leading-5 text-muted-foreground">
        <span>{FORMAT_META[episode.format]?.label ?? episode.format}</span>
        <span>{LENGTH_META[episode.length_bucket]?.label ?? episode.length_bucket}</span>
        {episode.full_audio_url && (
          <span className="inline-flex items-center gap-1">
            <Play className="h-3 w-3" aria-hidden />
            صوت
          </span>
        )}
        {episode.audio_status === "pending" && (
          <span className="inline-flex items-center gap-1">
            <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
            جارٍ التسجيل
          </span>
        )}
        {episode.play_count > 0 && <span className="tabular-nums">▶ {episode.play_count}</span>}
      </div>
    </Link>
  );
}

const Listen = () => {
  useDocumentTitle("استمع — إنجليزي");
  const navigate = useNavigate();
  const { activeDialect } = useDialect();
  const { language } = useInterfaceLanguage();
  const { data: episodes, isLoading, isError, isFetching, refetch } = useListenEpisodes();
  const generate = useGenerateListenEpisode();

  const [format, setFormat] = useState<ListenFormat>("podcast");
  const [length, setLength] = useState<ListenLength>("medium");
  const [audioMode, setAudioMode] = useState<ListenAudioMode>("on_demand");
  const [topic, setTopic] = useState("");
  const topicCategories = getTopicCategories(activeDialect);
  const [activeCategory, setActiveCategory] = useState(topicCategories[0].id);
  const currentCategory = topicCategories.find((c) => c.id === activeCategory) ?? topicCategories[0];

  const handleGenerate = async () => {
    const finalTopic = topic.trim();
    if (!finalTopic) return;
    try {
      const ep = await generate.mutateAsync({
        format,
        topic: finalTopic,
        topicCategory: currentCategory.id,
        length,
        audioMode,
      });
      toast.success("الحلقة جاهزة");
      navigate(`/listen/${ep.id}`);
    } catch (e) {
      console.error(e);
      toast.error(arabicMessage(e, "لم نستطع كتابة الحلقة. حاول مرة أخرى."));
    }
  };

  return (
    <AppShell wide>
      <PageCorner />
      <PageHeader
        section="استماع"
        title="استمع"
        word="Listen"
        subtitle="حلقات قصيرة بالإنجليزية، ومعنى كل سطر بلهجتك."
        hint={{
          title: "استمع",
          body: "حلقات إنجليزية نكتبها ونسجّلها لك: بودكاست ومحاضرات ومقابلات وقصص. اسمع من المكتبة، أو اطلب حلقة عن أي موضوع.",
        }}
      />

      <Tabs dir={isEnglishChrome(language) ? "ltr" : "rtl"} defaultValue="library">
        <TabsList className="grid w-full max-w-md grid-cols-2">
          <TabsTrigger value="library">المكتبة</TabsTrigger>
          <TabsTrigger value="create">أنشئ</TabsTrigger>
        </TabsList>

        <TabsContent value="library" className="pt-4">
          {isLoading ? (
            <div role="status" className="space-y-3">
              <span className="sr-only">جارٍ التحميل…</span>
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-24 rounded-[20px]" />
              ))}
            </div>
          ) : isError ? (
            <LoadError title="تعذّر تحميل الحلقات" onRetry={() => void refetch()} retrying={isFetching} />
          ) : !episodes?.length ? (
            <EmptyState
              variant="inline"
              title={`لا توجد حلقات بعد بشرح ${dialectName(activeDialect)}`}
              body="كن الأول، وافتح تبويب «أنشئ»."
            />
          ) : (
            <div className="border-t border-border lg:grid lg:grid-cols-2 lg:gap-x-10">
              {episodes.map((ep) => (
                <EpisodeRow key={ep.id} episode={ep} />
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="create" className="pt-4">
          <div className="grid gap-8 lg:grid-cols-2 lg:items-start lg:gap-10">
            <section aria-labelledby="listen-topic">
              <h2 id="listen-topic" className="text-subtitle font-semibold">
                عن ماذا؟
              </h2>
              <Input
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                aria-labelledby="listen-topic"
                dir="auto"
                placeholder="اكتب أي موضوع، أو اختر من الأسفل"
                className="mt-3 h-12"
              />
              <div className="mt-3 flex flex-wrap gap-2">
                {topicCategories.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    aria-pressed={activeCategory === c.id}
                    onClick={() => setActiveCategory(c.id)}
                    className={cn(
                      "min-h-11 rounded-full border px-4 text-sm font-medium transition-colors",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      activeCategory === c.id
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border hover:border-foreground/40",
                    )}
                  >
                    {c.labelAr}
                  </button>
                ))}
              </div>
              <ul aria-label="مواضيع مقترحة" dir="ltr" className="mt-3 border-t border-border">
                {currentCategory.topics.map((t) => (
                  <li key={t}>
                    <button
                      type="button"
                      lang="en"
                      data-no-translate
                      aria-pressed={topic === t}
                      onClick={() => setTopic(t)}
                      className={cn(
                        "block min-h-12 w-full border-b border-border py-2.5 text-start font-english text-[15px] leading-6 transition-colors hover:border-foreground/40",
                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        topic === t && "border-foreground font-semibold",
                      )}
                    >
                      {t}
                    </button>
                  </li>
                ))}
              </ul>
            </section>

            <div className="space-y-6">
              <section aria-labelledby="listen-format">
                <h2 id="listen-format" className="text-subtitle font-semibold">
                  الصيغة
                </h2>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {(Object.keys(FORMAT_META) as ListenFormat[]).map((f) => (
                    <Choice
                      key={f}
                      active={format === f}
                      title={FORMAT_META[f].label}
                      sub={FORMAT_META[f].blurb}
                      onClick={() => setFormat(f)}
                    />
                  ))}
                </div>
              </section>

              <section aria-labelledby="listen-length">
                <h2 id="listen-length" className="text-subtitle font-semibold">
                  الطول
                </h2>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  {(Object.keys(LENGTH_META) as ListenLength[]).map((l) => (
                    <Choice
                      key={l}
                      active={length === l}
                      title={LENGTH_META[l].label}
                      sub={LENGTH_META[l].sub}
                      onClick={() => setLength(l)}
                    />
                  ))}
                </div>
              </section>

              <section aria-labelledby="listen-audio">
                <h2 id="listen-audio" className="text-subtitle font-semibold">
                  الصوت
                </h2>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {(Object.keys(AUDIO_META) as ListenAudioMode[]).map((m) => (
                    <Choice
                      key={m}
                      active={audioMode === m}
                      title={AUDIO_META[m].label}
                      sub={AUDIO_META[m].blurb}
                      onClick={() => setAudioMode(m)}
                    />
                  ))}
                </div>
              </section>

              <div>
                <Button
                  size="lg"
                  className="w-full"
                  disabled={generate.isPending || !topic.trim()}
                  onClick={() => void handleGenerate()}
                >
                  {generate.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                  {generate.isPending ? "جارٍ كتابة حلقتك…" : "ولّد الحلقة"}
                </Button>
                {!topic.trim() && (
                  <p className="mt-2 text-center text-[13px] leading-5 text-muted-foreground">اختر موضوعاً أولاً.</p>
                )}
              </div>
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </AppShell>
  );
};

export default Listen;
