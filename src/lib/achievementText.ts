import type { Achievement } from "@/hooks/useGamification";
import { isEnglishChrome, loadInterfaceLanguage } from "@/lib/interfaceLanguage";
import { arCount } from "@/lib/strings";

type Named = Partial<Pick<Achievement, "name" | "name_arabic" | "requirement_type" | "requirement_value">>;

/** The badge's name in the interface's language; every badge has both. */
export function achievementName(achievement: Named | null | undefined): string {
  const english = isEnglishChrome(loadInterfaceLanguage());
  const [first, second] = english
    ? [achievement?.name, achievement?.name_arabic]
    : [achievement?.name_arabic, achievement?.name];
  return first?.trim() || second?.trim() || "وسام";
}

/**
 * What earns it, from the rule itself: the stored description is English only.
 * Null for a rule this version does not know.
 */
export function achievementGoal(achievement: Named | null | undefined): string | null {
  const n = achievement?.requirement_value ?? 0;
  if (n <= 0) return null;
  switch (achievement?.requirement_type) {
    case "reviews_completed":
      return arCount(n, { one: "بطاقة واحدة راجعتها", two: "بطاقتان راجعتهما", few: "بطاقات راجعتها", many: "بطاقة راجعتها" });
    case "words_learned":
      return arCount(n, { one: "كلمة واحدة تعلّمتها", two: "كلمتان تعلّمتهما", few: "كلمات تعلّمتها", many: "كلمة تعلّمتها" });
    case "streak_days":
      return arCount(n, { one: "يوم واحد", two: "يومان متتاليان", few: "أيام متتالية", many: "يوماً متتالياً" });
    default:
      return null;
  }
}
