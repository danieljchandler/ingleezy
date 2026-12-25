/**
 * Every learner tool in the app, from first letter to last, and where it lives.
 *
 * The Me page's search box reads this list. "I know it exists and I cannot
 * remember where it is" is a different job from helping someone choose what to
 * do next, and this is the answer to the first one.
 *
 * Paths are literals on purpose: `routeReachability` finds a feature's doors by
 * reading `to: "/..."` out of source, and so does a person grepping for them.
 * `toolIndex.test.ts` holds the list to the route manifest in both directions.
 */

/** Where a learner would find the tool without this list. */
export type ToolHome =
  | "استماع"
  | "قراءة"
  | "تحدّث"
  | "كتابة"
  | "كلمات وقواعد"
  | "العب"
  | "اسأل"
  | "أضِف"
  | "كلماتي"
  | "تعلّم"
  | "تقدّمك"
  | "اليوم"
  | "أنا";

export interface ToolEntry {
  /** What the app calls it. */
  label: string;
  /** Its English name: searchable, and what English chrome sorts by. */
  en: string;
  to: string;
  home: ToolHome;
  /** Hidden rather than listed as a door that bounces. */
  requires?: "auth" | "admin";
}

export const TOOL_INDEX: readonly ToolEntry[] = [
  { label: "أخبار السوق", en: "Souq News", to: "/souq-news", home: "قراءة" },
  { label: "أخطاؤك", en: "Your mistakes", to: "/mistakes", home: "كلمات وقواعد", requires: "auth" },
  { label: "أزواج الأصوات", en: "Sound pairs", to: "/sounds/pairs", home: "استماع" },
  { label: "أصوات الإنجليزية", en: "English sounds", to: "/sounds", home: "تحدّث" },
  { label: "أضِف مقطعك", en: "Add your own", to: "/add", home: "تعلّم", requires: "auth" },
  { label: "ارفع درساً مع معلّمك", en: "Tutor upload", to: "/tutor-upload", home: "أضِف", requires: "auth" },
  { label: "اسأل", en: "Ask", to: "/ask", home: "أنا" },
  { label: "اختبار القراءة", en: "Reading test (C-test)", to: "/placement/c-test", home: "تعلّم", requires: "auth" },
  { label: "اعرف مستواك", en: "Find your level", to: "/placement", home: "تعلّم" },
  { label: "الأسعار والباقات", en: "Pricing and plans", to: "/pricing", home: "أنا" },
  { label: "الأصدقاء", en: "Friends", to: "/friends", home: "أنا", requires: "auth" },
  { label: "الإحصاءات", en: "Statistics", to: "/analytics", home: "تقدّمك", requires: "auth" },
  { label: "الإعدادات", en: "Settings", to: "/settings", home: "أنا", requires: "auth" },
  { label: "التحدي اليومي", en: "Daily challenge", to: "/daily-challenge", home: "العب" },
  { label: "المحادثات السابقة", en: "Saved chats", to: "/saved-chats", home: "أنا", requires: "auth" },
  { label: "النطق", en: "Pronunciation", to: "/pronunciation", home: "تحدّث" },
  { label: "اليوم", en: "Today", to: "/today", home: "تعلّم" },
  { label: "بطاقات الدروس", en: "Lesson flashcards", to: "/learn", home: "كلمات وقواعد" },
  { label: "تدريب الاستماع", en: "Listening practice", to: "/listening", home: "استماع" },
  { label: "تدريب القراءة", en: "Reading practice", to: "/reading", home: "قراءة" },
  { label: "تدريب الكتابة", en: "Writing practice", to: "/write", home: "كتابة", requires: "auth" },
  { label: "ترجم", en: "Translate", to: "/translate", home: "اسأل", requires: "auth" },
  { label: "ترجمات محفوظة", en: "Saved translations", to: "/translate/saved", home: "أنا", requires: "auth" },
  { label: "تقدّمك", en: "Progress", to: "/progress", home: "أنا", requires: "auth" },
  { label: "تكلّم دقيقة", en: "Monologue", to: "/monologue", home: "تحدّث", requires: "auth" },
  { label: "تمارين القواعد", en: "Grammar drills", to: "/grammar", home: "كلمات وقواعد" },
  { label: "حلقات", en: "Episodes", to: "/listen", home: "استماع", requires: "auth" },
  { label: "دليل الثقافة", en: "Culture guide", to: "/culture-guide", home: "اسأل" },
  { label: "صورة إلى كلمات", en: "Photo to words", to: "/camera", home: "كلمات وقواعد", requires: "admin" },
  { label: "عبارات نقولها كل يوم", en: "Everyday phrases", to: "/everyday-phrases", home: "تحدّث" },
  { label: "كلمات إنجليزية تعرفها", en: "Words you know", to: "/words-you-know", home: "كلمات وقواعد" },
  { label: "عبارات جاهزة", en: "Set phrases", to: "/set-phrases", home: "كلمات وقواعد" },
  { label: "فيديوهات أعجبتني", en: "Liked videos", to: "/liked-videos", home: "أنا", requires: "auth" },
  { label: "قصص تفاعلية", en: "Interactive stories", to: "/stories", home: "قراءة" },
  { label: "كلمات من المقاطع", en: "Word clips", to: "/clips", home: "كلمات وقواعد", requires: "auth" },
  { label: "كلماتي", en: "My words", to: "/my-words", home: "أنا", requires: "auth" },
  { label: "كيف أقول…؟", en: "How do I say", to: "/how-do-i-say", home: "اسأل" },
  { label: "العب", en: "Play", to: "/play", home: "كلمات وقواعد" },
  { label: "ألعاب الكلمات", en: "Word games", to: "/vocab-games", home: "العب" },
  { label: "لوحة الصدارة", en: "Leaderboard", to: "/leaderboard", home: "أنا" },
  { label: "محلّل الميمز", en: "Meme analyzer", to: "/meme", home: "أضِف" },
  { label: "مراجعة", en: "Review", to: "/review", home: "كلمات وقواعد", requires: "auth" },
  { label: "معارك الكلمات", en: "Word battles", to: "/battles", home: "العب", requires: "auth" },
  { label: "مكالمة مع المعلّم", en: "Call your tutor", to: "/conversation", home: "تحدّث" },
  { label: "مكتبة الفيديو", en: "Video library", to: "/discover", home: "استماع" },
  { label: "مكتبة القراءة", en: "Reading library", to: "/reading-library", home: "قراءة" },
  { label: "ملخّصك", en: "Recap", to: "/recap", home: "اليوم", requires: "auth" },
  { label: "ملفك", en: "Profile", to: "/profile", home: "تقدّمك", requires: "auth" },
  { label: "منشور X", en: "Learn from X", to: "/learn-from-x", home: "أضِف" },
  { label: "ورقة تدريب", en: "Print a worksheet", to: "/print/worksheet", home: "كلماتي", requires: "auth" },
];

/** Hamza seats, taa marbuta, alef maqsura and vowel marks are spelling, not different words. */
export function foldForSearch(text: string): string {
  return text
    .normalize("NFKD")
    .toLowerCase()
    .replace(/\p{M}|\u0640/gu, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[…؟?().]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The entries a search matches, sorted by the name the learner reads. A blank
 * query matches all. Matches either name or the home, so "تحدّث" finds
 * everything under Speak as well as anything called that.
 */
export function searchTools(
  query: string,
  access: { signedIn: boolean; admin?: boolean },
  { english = false, index = TOOL_INDEX }: { english?: boolean; index?: readonly ToolEntry[] } = {},
): ToolEntry[] {
  const q = foldForSearch(query);
  return index
    .filter((t) => {
      if (t.requires === "auth" && !access.signedIn) return false;
      if (t.requires === "admin" && !access.admin) return false;
      return !q || [t.label, t.en, t.home].some((s) => foldForSearch(s).includes(q));
    })
    .sort((a, b) =>
      english ? a.en.localeCompare(b.en, "en") : foldForSearch(a.label).localeCompare(foldForSearch(b.label), "ar"),
    );
}
