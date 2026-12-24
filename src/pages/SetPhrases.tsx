import { useNavigate } from "react-router-dom";
import { BandTile } from "@/components/caption/BandTile";
import { WordRow } from "@/components/caption/WordRow";
import { AppShell } from "@/components/layout/AppShell";
import { EmptyState } from "@/components/layout/EmptyState";
import { PageHeader } from "@/components/layout/PageHeader";
import { RowsLoading } from "@/components/loading/RowsLoading";
import { RequestSituationCard } from "@/components/set-phrases/RequestSituationCard";
import { LoadFailed } from "@/components/shared/LoadFailed";
import { PageCorner } from "@/components/shell/PageCorner";
import { Button } from "@/components/ui/button";
import { useDialect } from "@/contexts/DialectContext";
import { useSetPhraseOccasions, useUserSetPhrasesDueCount } from "@/hooks/useSetPhrases";
import { PAGE_HINTS } from "@/lib/pageHints";
import { dialectName } from "@/lib/watch";

const SetPhrases = () => {
  const navigate = useNavigate();
  const { data: occasions, isLoading, isError, refetch } = useSetPhraseOccasions();
  const { data: dueCount = 0 } = useUserSetPhrasesDueCount();
  const { activeDialect } = useDialect();

  return (
    <AppShell wide>
      <div className="mb-3 empty:hidden"><PageCorner /></div>
      <PageHeader
        section="محادثة"
        meta={dialectName(activeDialect)}
        title="عبارات جاهزة"
        word="Phrases"
        subtitle="ما يقوله الناس فعلاً في كل موقف، ومعناه بلهجتك"
        hint={PAGE_HINTS["set-phrases"]}
      />
      <div className="grid gap-x-12 gap-y-8 lg:grid-cols-2 lg:items-start">
        <div className="space-y-8">
          <div>
            <BandTile
              title="تمرين منوّع"
              subtitle="نعطيك الموقف، وتقول العبارة أو تختارها"
              word="Mixed"
              onClick={() => navigate("/set-phrases/practice")}
            />
            <Button
              size="lg"
              variant={dueCount > 0 ? "default" : "outline"}
              className="mt-2 w-full"
              onClick={() => navigate("/set-phrases/review")}
              disabled={dueCount === 0}
            >
              {`راجع (${dueCount})`}
            </Button>
          </div>
          <RequestSituationCard />
        </div>

        <section>
          <h2 className="border-b border-foreground/70 pb-1.5 font-sans text-lg font-semibold leading-7">حسب المناسبة</h2>
          {isLoading ? (
            <RowsLoading className="mt-3" />
          ) : isError ? (
            <LoadFailed variant="inline" title="تعذّر تحميل المناسبات" onRetry={() => void refetch()} />
          ) : !occasions?.length ? (
            <EmptyState
              variant="inline"
              title="لا مناسبات بعد"
              body="نضيف المناسبات للهجتك قريباً. حتى ذلك الحين، صف موقفك ونكتب لك عباراته."
            />
          ) : (
            occasions.map((o) => (
              <WordRow
                key={o.id}
                title={o.name_arabic || o.name}
                word={o.name}
                onClick={() => navigate(`/set-phrases/practice?occasion=${o.id}`)}
              />
            ))
          )}
        </section>
      </div>
    </AppShell>
  );
};

export default SetPhrases;
