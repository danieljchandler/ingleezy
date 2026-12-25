/**
 * The things a learner can do, and where each one lives.
 *
 * This is the navigation model in one file: four skills on the Learn page, one
 * wide fifth block for the words and grammar that run through all of them, and
 * under each the activities that train it.
 *
 * A skill opens its own page rather than one activity. Pointing "Read" straight
 * at /reading, one of four reading surfaces, left the other three with no door
 * a reader would think to try.
 */

/** One thing you can go and do, listed under the skill it trains. */
export interface Activity {
  /** Arabic label: this is chrome, so it is the learner's language. */
  label: string;
  /** One line on what it is. */
  description: string;
  to: string;
  /** Its name in English, drawn big where an icon would sit. */
  word: string;
  /** Hidden rather than shown broken without it. */
  requires?: "auth" | "admin";
  /** Subhead this row sits under, on the Words & Grammar page. */
  group?: ActivityGroup;
  /** Listed under another skill as well, and says which. */
  alsoUnder?: string;
}

/** The subheads of the Words & Grammar page, in the order they render. */
export type ActivityGroup = "words" | "grammar";

export const ACTIVITY_GROUP_LABELS: Record<ActivityGroup, string> = {
  words: "الكلمات",
  grammar: "القواعد",
};

export type SkillId = "listen" | "read" | "speak" | "write" | "words";

export interface SkillPage {
  id: SkillId;
  label: string;
  /** The skill's name in English, the tile's picture. */
  word: string;
  /** One line under the title on its page. */
  description: string;
  to: string;
  /** Primary first: the one a learner picking this skill most likely wants. */
  activities: Activity[];
}

/** The four language skills. Order is the one every syllabus uses. */
export const SKILLS: SkillPage[] = [
  {
    id: "listen",
    label: "استماع",
    word: "Listen",
    description: "درّب أذنك على الإنجليزية كما تُقال.",
    to: "/skills/listen",
    activities: [
      { label: "تدريب الاستماع", description: "إملاء وفهم وسرعة على مستواك", to: "/listening", word: "Dictation" },
      { label: "أزواج الأصوات", description: "ميّز بين الأصوات المتشابهة، مثل ship وsheep", to: "/sounds/pairs", word: "Pairs" },
      { label: "حلقات", description: "صوت متدرّج، جملة بعد جملة", to: "/listen", word: "Episodes", requires: "auth" },
      { label: "مكتبة الفيديو", description: "كل المقاطع، بحسب المستوى والموضوع", to: "/discover", word: "Videos" },
    ],
  },
  {
    id: "read",
    label: "قراءة",
    word: "Read",
    description: "نصوص على مستواك، والمس أي كلمة لتعرف معناها.",
    to: "/skills/read",
    activities: [
      { label: "تدريب القراءة", description: "نصوص قصيرة مكتوبة لمستواك", to: "/reading", word: "Passages" },
      { label: "مكتبة القراءة", description: "قصص متدرّجة تقرؤها على مهلك", to: "/reading-library", word: "Library" },
      { label: "أخبار السوق", description: "أخبار اليوم بإنجليزية بسيطة", to: "/souq-news", word: "News" },
      { label: "قصص تفاعلية", description: "أنت تختار كيف تكمل القصة", to: "/stories", word: "Stories" },
    ],
  },
  {
    id: "speak",
    label: "تحدّث",
    word: "Speak",
    description: "تكلّم بصوتك، واسمع ما يحتاج إلى تحسين.",
    to: "/skills/speak",
    activities: [
      { label: "مكالمة مع المعلّم", description: "تحدّث عن أي موضوع، وتصلك التصحيحات بلهجتك", to: "/conversation", word: "Call" },
      { label: "النطق", description: "سجّل صوتك واعرف ما تصلحه", to: "/pronunciation", word: "Say it" },
      { label: "أصوات الإنجليزية", description: "الأصوات غير الموجودة في العربية، صوتاً صوتاً", to: "/sounds", word: "Sounds" },
      { label: "تكلّم دقيقة", description: "تكلّم دون توقّف وراقب طلاقتك تتحسّن", to: "/monologue", word: "Monologue", requires: "auth" },
      { label: "كيف أقول…؟", description: "اكتب ما تريد قوله بالعربية واعرف كيف يُقال", to: "/ask", word: "How do I" },
      { label: "عبارات نقولها كل يوم", description: "نعيماً، تسلم إيدك، وما يقابلها بالإنجليزية", to: "/everyday-phrases", word: "Every day" },
      { label: "عبارات جاهزة", description: "ما يقوله الناس فعلاً في كل موقف", to: "/set-phrases", word: "Phrases", alsoUnder: "كلمات وقواعد" },
    ],
  },
  {
    id: "write",
    label: "كتابة",
    word: "Write",
    description: "اكتب كما يكتب الناس، وتُصحَّح كتابتك مع الشرح.",
    to: "/skills/write",
    activities: [
      { label: "تدريب الكتابة", description: "ردّ على رسالة واحصل على تصحيحها", to: "/write", word: "Reply" },
      { label: "تمارين القواعد", description: "تمارين على ما يتكرر خطؤك فيه", to: "/grammar", word: "Grammar", alsoUnder: "كلمات وقواعد" },
    ],
  },
];

/**
 * The fifth block: what runs through every skill rather than belonging to one.
 * Kept out of `SKILLS`, so "a closed set of four" stays true.
 */
export const FOUNDATION: SkillPage = {
  id: "words",
  label: "كلمات وقواعد",
  word: "Words",
  description: "ما تبني عليه المهارات الأربع كلها.",
  to: "/skills/words",
  activities: [
    // The due count is added at render time, from useSRSStats.
    { label: "مراجعة", description: "البطاقات التي حان وقتها", to: "/review", word: "Review", requires: "auth", group: "words" },
    { label: "كلماتي", description: "كل كلمة وعبارة حفظتها", to: "/my-words", word: "My words", requires: "auth", group: "words" },
    { label: "كلمات من المقاطع", description: "كلمات جديدة من لحظات حقيقية قصيرة", to: "/clips", word: "Clips", requires: "auth", group: "words" },
    { label: "كلمات إنجليزية تعرفها", description: "تستعملها بالعربية كل يوم، وهكذا تُنطق", to: "/words-you-know", word: "You know", group: "words" },
    { label: "عبارات جاهزة", description: "ما يقوله الناس فعلاً في كل موقف", to: "/set-phrases", word: "Phrases", group: "words", alsoUnder: "تحدّث" },
    { label: "صورة إلى كلمات", description: "صوّر ما حولك وتعلّم أسماءه", to: "/camera", word: "Camera", requires: "admin", group: "words" },
    { label: "العب", description: "ألعاب ومعارك والتحدي اليومي", to: "/play", word: "Play", group: "words" },
    { label: "تمارين القواعد", description: "تمارين على ما يتكرر خطؤك فيه", to: "/grammar", word: "Grammar", group: "grammar", alsoUnder: "كتابة" },
    { label: "أخطاؤك", description: "ما يتكرر تعثّرك فيه، وتمرين عليه", to: "/mistakes", word: "Mistakes", requires: "auth", group: "grammar" },
  ],
};

export const SKILL_BY_ID = new Map<string, SkillPage>([...SKILLS, FOUNDATION].map((s) => [s.id, s]));

/** The course: thirty lessons in order. */
export const LEARNING_PATH = {
  id: "path",
  label: "مسار التعلّم",
  word: "Path",
  to: "/curriculum",
} as const;
