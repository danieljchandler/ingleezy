import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { arCount } from "@/lib/strings";
import { ENGLISH_SOUNDS } from "@/data/englishSounds";

const STORAGE_KEY = "ingleezy:sounds:milestone-seen";

const THRESHOLDS = [7, 14, 21, ENGLISH_SOUNDS.length];

function getSeen(): number[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

/**
 * Records the dismissed milestone *and every one below it*.
 *
 * Recording only the threshold that was on screen made the banner count
 * downwards. A learner whose progress arrives in one go — which is what happens
 * on a second device, or on any account restored from the server — is
 * congratulated on 28, dismisses it, and next visit is congratulated on 21.
 * Then 14. Then 7: four celebrations of milestones they passed weeks ago, each
 * a smaller number than the last. Worse, the effect reruns on `masteredCount`,
 * so the next one arrived without even a reload.
 *
 * Marking everything at or below is what "show the highest unseen" already
 * implies: crossing 28 means 21 happened too.
 */
function markSeen(threshold: number) {
  try {
    const cur = new Set(getSeen());
    for (const t of THRESHOLDS) {
      if (t <= threshold) cur.add(t);
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...cur]));
  } catch {
    /* ignore */
  }
}

interface Props {
  masteredCount: number;
}

/**
 * One-time celebratory banner shown when the learner crosses 7/14/21/30 mastered sounds.
 * Dismissal is remembered in localStorage so the banner doesn't reappear.
 */
export const MilestoneBanner = ({ masteredCount }: Props) => {
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    const seen = new Set(getSeen());
    // Show the highest unseen threshold the user has reached
    const candidate = [...THRESHOLDS].reverse().find((t) => masteredCount >= t && !seen.has(t));
    if (candidate) setActive(candidate);
  }, [masteredCount]);

  if (active === null) return null;

  const dismiss = () => {
    markSeen(active);
    setActive(null);
  };

  return (
    <div role="status" className="mb-6 flex items-center gap-3 rounded-[28px] bg-primary py-3 pe-3 ps-5 text-primary-foreground">
      <div className="min-w-0 flex-1">
        <p className="text-lg font-semibold leading-8">
          أتقنت{" "}
          {arCount(active, { one: "صوتاً واحداً", two: "صوتين", few: "أصوات", many: "صوتاً" })}!
        </p>
        <p className="text-[13px] leading-5 text-primary-foreground/80">
          {active === ENGLISH_SOUNDS.length
            ? "أنهيت رحلة الأصوات كاملة"
            : "استمر، فالرحلة مستمرة."}
        </p>
      </div>
      <button
        type="button"
        onClick={dismiss}
        className="grid h-11 w-11 shrink-0 place-items-center rounded-full transition-colors hover:bg-primary-foreground/10"
        aria-label="إغلاق"
      >
        <X className="h-5 w-5" />
      </button>
    </div>
  );
};
