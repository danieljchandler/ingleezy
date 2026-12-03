/**
 * Bilingual status copy for the long AI waits.
 *
 * These strings are **chrome, not content**. They are never spoken by TTS and
 * never enter the SRS/vocabulary pipeline. Chrome copy uses simple Modern
 * Standard Arabic (MSA) with no harakat — unvowelled MSA reads cleanly across
 * regions without picking a single spoken dialect.
 *
 * `getDeck` takes an optional dialect so per-dialect decks can be added later
 * without touching a single call site.
 *
 * The English is not a literal translation of the Arabic — it's the same beat,
 * told in English.
 */

export interface LoadingMessage {
  /** Simple MSA (no harakat). Rendered RTL with lang="ar". */
  ar: string;
  /** The same beat in English. This is the line screen readers get. */
  en: string;
}

export type LoadingTask =
  | "passage"
  | "story"
  | "episode"
  | "episodeAudio"
  | "transcribeAnalysis"
  | "pronunciation"
  | "grammarDrill"
  | "scrape"
  | "analyze"
  | "quiz"
  | "image"
  | "generic";

/**
 * Decks are ordered narratives, never shuffled wholesale: entry 0 is literal and
 * honest, the middle carries the motif, and the **last entry is held for as long
 * as the wait runs**. Cycling back round to "Setting up…" at t=80s is a lie and
 * reads as a hang, so `messageIndexForElapsed` clamps instead of wrapping.
 */
export const LOADING_DECKS: Record<LoadingTask, readonly LoadingMessage[]> = {
  // Up to PASSAGE_TIMEOUT_MS = 110s. The longest wait in the app, so it gets the
  // longest deck; see ReadingPractice for the matching dwell.
  passage: [
    { ar: "نجهز لك قراءة جديدة", en: "Setting up a fresh passage…" },
    { ar: "نعد النص على مهل", en: "Taking a moment to prepare…" },
    { ar: "نختار كلمات تعرفها", en: "Picking words you already know…" },
    { ar: "نرتب السطور بعناية", en: "Arranging the lines carefully…" },
    { ar: "نضبط الصياغة والوضوح", en: "Polishing the phrasing and flow…" },
    { ar: "نراجع الترجمة", en: "Checking the translation…" },
    { ar: "ما زلنا نعمل… لم ننسك", en: "Still going — we haven't forgotten you" },
  ],

  story: [
    { ar: "نفتح دفتر الحكايات", en: "Opening the book of tales…" },
    { ar: "كان يا ما كان…", en: "Once upon a time…" },
    { ar: "نضيف بعض التفاصيل", en: "Adding a little colour…" },
    { ar: "الحكاية في طريقها إليك", en: "The story is on its way…" },
  ],

  episode: [
    { ar: "نكتب حلقة اليوم", en: "Writing today's episode…" },
    { ar: "نوزع الأدوار والحوار", en: "Working out who says what…" },
    { ar: "نجهز مشهد الحلقة", en: "Setting the scene…" },
  ],

  episodeAudio: [
    { ar: "نجمع الأصوات", en: "Gathering the voices…" },
    { ar: "بدأ تسجيل الصوت", en: "Mic's on — recording…" },
    { ar: "نحسن جودة التسجيل", en: "Tidying up the recording…" },
    { ar: "أوشكنا على الانتهاء", en: "Nearly there…" },
  ],

  transcribeAnalysis: [
    { ar: "نحلل الكلام كلمة بكلمة", en: "Unpicking it word by word…" },
    { ar: "نستخرج القواعد اللغوية", en: "Hunting down the grammar…" },
    { ar: "نرتب المفردات", en: "Sorting out the vocabulary…" },
    { ar: "لم يبق إلا القليل", en: "Almost done…" },
  ],

  pronunciation: [
    { ar: "نستمع إليك بعناية", en: "Having a good listen…" },
    { ar: "نقارن نطقك", en: "Comparing your pronunciation…" },
    { ar: "لحظة من فضلك", en: "One moment…" },
  ],

  grammarDrill: [
    { ar: "نجهز التمرين المناسب", en: "Cooking up an exercise…" },
    { ar: "نختار الأمثلة", en: "Picking the examples…" },
    { ar: "جاهز خلال لحظات", en: "Ready in a moment…" },
  ],

  scrape: [{ ar: "نجلب المنشور", en: "Fetching the post…" }],

  analyze: [
    { ar: "نقرأ النص", en: "Reading it through…" },
    { ar: "نستخرج الكلمات المفيدة", en: "Pulling out the useful words…" },
    { ar: "لحظة واحدة", en: "Just a moment…" },
  ],

  quiz: [
    { ar: "نجهز الأسئلة", en: "Setting your questions…" },
    { ar: "لا تغش!", en: "No peeking…" },
  ],

  image: [
    { ar: "الرسام يرسم", en: "Our artist is painting…" },
    { ar: "نلون الصورة", en: "Adding the colours…" },
  ],

  generic: [
    { ar: "لحظة…", en: "One moment…" },
    { ar: "جار التحضير", en: "Getting things ready…" },
    { ar: "أوشكنا على الانتهاء", en: "Nearly there…" },
  ],
};

/**
 * The tutor upload pipeline reports *real* progress (`useTutorUpload` drives a
 * genuine percentage), so it gets no rotating deck — replacing honest stage
 * labels with jokes would be a downgrade. Instead the real English label stays
 * verbatim and picks up an Arabic companion here, matched by prefix so the
 * dynamic "Generating images (3 of 12)…" resolves too.
 */
const TUTOR_COMPANIONS: ReadonlyArray<readonly [prefix: string, ar: string]> = [
  ["Uploading audio", "نرفع التسجيل"],
  ["Transcribing audio", "نفرغ الكلام"],
  ["Segmenting transcript", "نقسم الكلام"],
  ["Classifying vocabulary", "نرتب المفردات"],
  ["Preparing audio clips", "نجهز المقاطع"],
  ["Generating images", "الرسام يرسم"],
  ["Decoding audio", "نعالج الصوت"],
  ["Clipping", "نقص المقاطع"],
  ["Saving flashcards", "نحفظ البطاقات"],
];

/** Arabic companion for a real progress label. Falls back to a neutral line. */
export function arabicCompanionFor(label: string): string {
  const hit = TUTOR_COMPANIONS.find(([prefix]) => label.startsWith(prefix));
  return hit ? hit[1] : "قيد التنفيذ";
}

/**
 * Resolve a deck. `dialect` is accepted but not yet used — it's here so
 * per-dialect decks can land later as a pure addition.
 */
export function getDeck(
  task: LoadingTask,
  _dialect?: string,
): readonly LoadingMessage[] {
  return LOADING_DECKS[task] ?? LOADING_DECKS.generic;
}
