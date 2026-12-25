import { Link } from "react-router-dom";
import { BarChart3 } from "lucide-react";
import { StatBand } from "@/components/caption";
import { EmptyState } from "@/components/layout/EmptyState";
import { LoadingPanel } from "@/components/loading/LoadingPanel";
import { BarsChart, GrowthLine, ShareRows } from "@/components/progress/BarsChart";
import { Figures, ProgressSection } from "@/components/progress/ProgressSection";
import { QueryErrorState } from "@/components/shared/QueryErrorState";
import { Button } from "@/components/ui/button";
import { useLearningAnalytics, type AnalyticsData } from "@/hooks/useAnalytics";
import { useSRSStats } from "@/hooks/useSRSStats";
import { dayMonthText, fullDayText, weekdayShort, weekdayText } from "@/lib/dayText";
import { arCount, AR } from "@/lib/strings";

const reviewsText = (n: number) => arCount(n, { one: "مراجعة واحدة", two: "مراجعتان", few: "مراجعات", many: "مراجعة" });
const cardsText = (n: number) => arCount(n, { one: "بطاقة واحدة", two: "بطاقتان", few: "بطاقات", many: "بطاقة" });
const wordsText = (n: number) => arCount(n, { one: "كلمة واحدة", two: "كلمتان", few: "كلمات", many: "كلمة" });

/** What the figures add up to, in at most three sentences. */
function insights(a: AnalyticsData): string[] {
  const lines: string[] = [];
  if (a.totalReviews > 10 && a.accuracy < 60) {
    lines.push("دقتك تحت 60%. راجع كلمات أقل كل يوم، وخذ وقتك في كل بطاقة.");
  } else if (a.totalReviews > 10 && a.accuracy >= 80) {
    lines.push(`تتذكّر ${a.accuracy}% مما تراجعه. جاهز لكلمات جديدة.`);
  }
  if (a.currentStreak === 0 && a.longestStreak > 0) {
    lines.push(`أطول سلسلة لك ${AR.streak.days(a.longestStreak)}. ابدأ سلسلة جديدة اليوم.`);
  }
  if (a.topMistakes.length > 0) {
    lines.push("ابدأ بالكلمات التي تحتاج تركيزاً: هي أسرع طريق إلى دقة أعلى.");
  }
  return lines.slice(0, 3);
}

/**
 * The statistics tab of Progress: every figure the app can actually back up,
 * one plain chart to a question, and words instead of colours.
 */
const LearningAnalytics = () => {
  const { data: analytics, isPending, isError, error, refetch } = useLearningAnalytics();
  const srs = useSRSStats();

  if (isPending) return <LoadingPanel variant="page" />;
  if (isError && !analytics) {
    return <QueryErrorState error={error} onRetry={() => void refetch()} title="تعذّر تحميل إحصاءاتك" />;
  }

  const { totalWords, masteredWords, totalReviews } = analytics;
  const masteryPercent = totalWords > 0 ? Math.round((masteredWords / totalWords) * 100) : 0;
  const maxDaily = Math.max(...analytics.dailyActivity.map((d) => d.reviews));
  const lastDay = analytics.dailyActivity.length - 1;
  const lastWeek = analytics.weeklyAccuracy.length - 1;
  const growth = analytics.vocabGrowth;
  const advice = insights(analytics);

  return (
    <div className="pb-10">
      <StatBand
        stats={[
          { value: totalWords, label: "إجمالي الكلمات" },
          { value: `${masteryPercent}%`, label: "أتقنتها" },
          { value: totalReviews > 0 ? `${analytics.accuracy}%` : "—", label: "الدقة" },
          { value: analytics.currentStreak, label: "أيام متتالية" },
        ]}
      />

      <div className="mt-5 border-b border-border pb-5">
        <Figures
          items={[
            { value: totalReviews.toLocaleString("en-US"), label: "المراجعات" },
            { value: `≈ ${analytics.studyMinutes}`, label: "دقيقة دراسة (تقديري)" },
            { value: analytics.totalXP.toLocaleString("en-US"), label: `نقطة، المستوى ${analytics.level}` },
            { value: analytics.longestStreak, label: "أطول سلسلة بالأيام" },
          ]}
        />
      </div>

      {totalWords === 0 && (
        <EmptyState
          icon={BarChart3}
          title="لا كلمات بعد"
          body="احفظ أول كلمة وراجعها، وتبدأ الأرقام هنا بالحركة."
          action={
            <Button asChild className="min-h-11">
              <Link to="/learn">ابدأ درساً</Link>
            </Button>
          }
          variant="inline"
        />
      )}

      <div className="mt-8 grid items-start gap-x-12 gap-y-10 lg:grid-cols-2">
        <ProgressSection title="هذا الأسبوع">
          <Figures
            items={[
              { value: analytics.wordsLearnedThisWeek, label: "كلمات جديدة" },
              { value: analytics.challengeStreak, label: "أيام تحدٍّ متتالية" },
              { value: analytics.challengesCompleted, label: "تحديات أكملتها منذ البداية" },
            ]}
          />
          {advice.length > 0 && (
            <ul className="mt-4 space-y-2 border-t border-border pt-4 text-[15px] leading-7">
              {advice.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
        </ProgressSection>

        <ProgressSection
          title="إتقان الكلمات"
          note="الكلمة تنتقل من صف إلى الذي تحته كلما طالت المدة التي تتذكّرها فيها. المتقنة تبقى معك شهرين أو أكثر."
        >
          <ShareRows
            total={totalWords}
            rows={analytics.stageBreakdown.map(({ stage, count }) => ({ key: stage, label: stage, count }))}
          />
        </ProgressSection>

        <ProgressSection title="المراجعات القادمة" note="مجموع المنهج مع كلماتك المحفوظة، في الأيام السبعة القادمة.">
          {srs.isPending ? (
            <LoadingPanel variant="inline" />
          ) : srs.isError && !srs.data ? (
            <QueryErrorState size="inline" error={srs.error} onRetry={() => void srs.refetch()} title="تعذّر تحميل المراجعات القادمة" />
          ) : (
            <>
              <BarsChart
                label="البطاقات المستحقة في كل يوم"
                bars={srs.data.forecast.map(({ date, count }, i) => ({
                  key: date,
                  value: count,
                  label: i === 0 ? "اليوم" : i === 1 ? "غداً" : weekdayShort(date),
                  title: `${i === 0 ? "اليوم" : i === 1 ? "غداً" : weekdayText(date)}: ${cardsText(count)}`,
                  strong: i === 0,
                }))}
              />
              <div className="mt-4">
                <Figures
                  items={[
                    { value: srs.data.forecast[0]?.count ?? 0, label: "مستحقة اليوم" },
                    { value: srs.data.totalCards, label: "كل البطاقات" },
                    {
                      value: srs.data.stageBreakdown.new === srs.data.totalCards ? "—" : `${srs.data.retentionRate}%`,
                      label: "تتذكّرها عند المراجعة",
                    },
                  ]}
                />
              </div>
            </>
          )}
        </ProgressSection>

        <ProgressSection title="مراجعاتك في آخر 14 يوماً">
          {analytics.historyFailed ? (
            <QueryErrorState size="inline" error={null} onRetry={() => void refetch()} title="تعذّر تحميل سجل المراجعات" />
          ) : maxDaily === 0 ? (
            <p className="py-6 text-sm leading-6 text-muted-foreground">لا مراجعات في هذه المدة. راجع اليوم ويظهر أول عمود.</p>
          ) : (
            <BarsChart
              label="المراجعات في كل يوم"
              zeros={false}
              bars={analytics.dailyActivity.map(({ date, reviews }, i) => ({
                key: date,
                value: reviews,
                label: i === 0 ? dayMonthText(date) : i === lastDay ? "اليوم" : undefined,
                title: `${fullDayText(date)}: ${reviews === 0 ? "لا مراجعات" : reviewsText(reviews)}`,
                strong: i === lastDay,
              }))}
            />
          )}
        </ProgressSection>

        {!analytics.historyFailed && analytics.weeklyAccuracy.some((w) => w.accuracy !== null) && (
          <ProgressSection title="دقتك أسبوعاً بأسبوع" note="من كل 100 مراجعة، كم مرة تذكّرت الكلمة. تحت كل عمود اليوم الذي يبدأ به الأسبوع.">
            <BarsChart
              label="الدقة في كل أسبوع"
              max={100}
              format={(value) => `${value}%`}
              bars={analytics.weeklyAccuracy.map(({ week, accuracy, reviews }, i) => ({
                key: week,
                value: accuracy,
                label: dayMonthText(week),
                title: `الأسبوع من ${dayMonthText(week)}: ${accuracy === null ? "لا مراجعات" : `${accuracy}%، ${reviewsText(reviews)}`}`,
                strong: i === lastWeek,
              }))}
            />
          </ProgressSection>
        )}

        {growth.length > 1 && (
          <ProgressSection title="نمو المفردات">
            <GrowthLine
              label={`من ${wordsText(growth[0].total)} في ${dayMonthText(growth[0].date)} إلى ${wordsText(totalWords)} اليوم`}
              points={growth.map((point) => point.total)}
              start={`${dayMonthText(growth[0].date)}: ${growth[0].total}`}
              end={`اليوم: ${totalWords}`}
            />
          </ProgressSection>
        )}

        {analytics.topMistakes.length > 0 && (
          <ProgressSection
            title="كلمات تحتاج تركيزاً"
            note="النسبة هي عدد المرات التي نسيتها فيها من كل مراجعاتها."
            action={
              <Link to="/mistakes" className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4 hover:text-accent-ink">
                كل أخطائك
              </Link>
            }
          >
            <ul className="divide-y divide-border">
              {analytics.topMistakes.map(({ word, meaning, errorRate }) => (
                <li key={`${word}-${meaning}`} className="flex min-h-14 items-center gap-3 py-2">
                  <span className="min-w-0 flex-1" data-no-translate>
                    <bdi lang="en" dir="ltr" className="block truncate font-semibold leading-6 text-start rtl:text-right">{word}</bdi>
                    <span dir="rtl" lang="ar" className="block truncate text-[13px] leading-5 text-muted-foreground ltr:text-left">{meaning}</span>
                  </span>
                  <span className="text-end text-sm font-semibold tabular-nums">{`نسيتها ${errorRate}%`}</span>
                </li>
              ))}
            </ul>
          </ProgressSection>
        )}
      </div>
    </div>
  );
};

export default LearningAnalytics;
