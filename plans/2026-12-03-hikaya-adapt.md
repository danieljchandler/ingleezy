# Take Hikaya's bones, fix what is wrong for an Arabic speaker learning English

Written 2026-12-03, Claude Code (Fable 5.2), from Ingleezy `95ad988` and Hikaya
(`C:\dev\arabic-buddy`) `f7909f41`. **PLAN CHECKED (2026-12-03, Antigravity).** Decisions
D1–D6 recorded; every row below verified against the named files in both repos. Wave 1
(`1a`, `2`, `3`, `4`, `10a`, `11`) merged; Wave 2 (`1b`, `5`, `6a`) in progress.

How the facts were gathered: two read-only surveys, one per repo. Rows marked **checked** I
re-read at the line named. Every other row is a survey claim: the plan check re-reads it before
a step is built on it.

## Goal

Ingleezy was forked from Hikaya on 2026-08-13. Hikaya has had about 315 commits since
mid-October that Ingleezy never received, and Ingleezy still carries pieces that only make sense
when the learner is an English speaker learning Arabic. At the end of this plan:

1. No learner-facing screen or prompt treats the learner as someone learning Arabic.
2. Ingleezy has the parts of Hikaya's recent work that are about learning, not about Arabic.
3. The English problems Arabic speakers actually have are each taught somewhere.

## Decisions (Daniel, 2026-12-03)

- **D1. The clip feed is the home screen.** Yes: `/` is the feed, the dashboard moves to
  `/today`. The rebrand's argument is "the product is a clip with one word lit up". Step 7.
- **D2. The chrome speaks simple MSA.** Dialect appears only in generated explanations. Today it
  mixes Gulf ("وش كنت تسوي"), Egyptian (meta tags) and MSA (onboarding); three hand-written
  dialect string sets would need three native checkers. Step 6.
- **D3. `/transcribe` and Native feedback are hidden** until there is an English version. Both
  still serve Arabic (Arabic ASR; a queue of Arabic dialect reviewers). Step 5.
- **D4. There is no English curriculum; it has to be built.** The path tile's "قريباً" is the
  true state and stays. `/curriculum` is routed with nothing English behind it, so step 5 closes
  that door too. Building the curriculum is its own plan (step 12).
- **D5. Three dialects only: Gulf, Egyptian, Yemeni.** The Gulf country sub-dialects leave
  Settings. Step 4.
- **D6. No Latin-letters on-ramp.** The learners are adults who already read Latin script. G5 is
  dropped.

## State today

### Wrong for an Arabic speaker learning English

| # | Fact | Where | Verdict |
| --- | --- | --- | --- |
| W1 | Push-to-talk in the conversation simulator sends the learner's English speech to an Arabic ASR. **checked** | `src/pages/ConversationSimulator.tsx:225` (`munsit-transcribe`) | **Confirmed.** English ASR endpoint (Deepgram + Gemini fallback) is `supabase/functions/deepgram-transcribe/index.ts` accepting multipart `FormData` (`audio` + `language="en"`) at `:129-133,241-246`, not `_shared/asrConfig.ts`. |
| W2 | The mnemonic prompt is "helping English speakers memorize ${dialect} Arabic". **checked** | `supabase/functions/generate-mnemonic/index.ts:32`; caller `src/components/review/LeechHelperPanel.tsx:81` | **Confirmed.** |
| W3 | The word jingle is sung in Arabic with tashkeel and teaches the Arabic word. **checked** | `supabase/functions/generate-word-jingle/index.ts:76,88,127`; caller `src/pages/MyWordsReview.tsx:457` | **Confirmed.** (`generate-phrase-jingle/index.ts` is already English at `:45,57-69`.) |
| W4 | The referral share text is English and says "I'm learning spoken Arabic". **checked** | `src/components/social/ReferralCard.tsx:75-76` | **Confirmed.** |
| W5 | Two dialect pickers disagree: Settings has Gulf countries and no Yemeni, onboarding has Gulf / Egyptian / Yemeni. Settings buttons are `text-left` in an RTL screen. **checked** | `src/pages/Settings.tsx:29-38,353,379`; `src/pages/Onboarding.tsx:33-37` | **Confirmed** (tightened Onboarding line ref from `:29-36` to `:33-37`; `DialectContext.tsx:13` already aliases `Dialect` from `src/config.ts`). |
| W6 | The lesson quiz reads the Arabic word aloud (`text: word.word_arabic`), not the English one. **checked that the line exists; not that the English is never spoken** | `src/components/learn/QuizCard.tsx:50`; `src/components/design-system/VocabularyCard.tsx:55` | **Confirmed & expanded.** `QuizCard.tsx:50` (`text: word.word_arabic`; English result text `:212-213`); `VocabularyCard.tsx:55` (`text: word.word_arabic`; `AnswerReveal` `:182-232` reveals Arabic via `"ورّني العربي"`). See W14. |
| W7 | Library's path tile is locked "قريباً" while `/curriculum` is routed. **checked (the label)** | `src/pages/Library.tsx:117-129`; `src/App.tsx:270`; `src/pages/Learn.tsx:340` | **Confirmed.** `/curriculum` is routed at `App.tsx:270` and linked from `Learn.tsx:340`. |
| W8 | `/transcribe` runs Arabic ASR then `analyze-gulf-arabic`, with English toasts; linked from Me and Pronunciation | `src/pages/Transcribe.tsx:578-589,697-755,905`; `src/pages/MeHub.tsx:59`; `src/pages/PronunciationPractice.tsx:459`; `src/pages/MyTranscriptions.tsx:127,181` | **Corrected.** `Pronunciation.tsx` does not exist — the real caller is `src/pages/PronunciationPractice.tsx:459`. Also linked from `src/pages/MyTranscriptions.tsx:127,181` (linked at `MeHub.tsx:51`). |
| W9 | Native feedback says "write something in dialect" and queues to `dialect_native_reviews`. **checked (the comment)** | `src/pages/NativeFeedback.tsx:33,115,149`; `supabase/functions/native-feedback/index.ts:126`; `src/pages/MeHub.tsx:85` | **Corrected.** Comment at `:33`; live English prompt is at `:115` and button at `:149` (`:156` is the out-of-credits message); queues to `dialect_native_reviews` at `supabase/functions/native-feedback/index.ts:126`; linked at `MeHub.tsx:85`. |
| W10 | The live tutor call asks OpenAI for `gpt-realtime-2`, and the hub says the project has only a Google AI Studio key. If so the call cannot connect | `supabase/functions/realtime-session-token/index.ts:25,188,246,295`; vault `projects/ingleezy.md` decision 2026-12-01 | **Corrected (line ref).** `:25` sets `gpt-realtime-2`, `:188` reads `OPENAI_API_KEY`, `:246,295` call `api.openai.com/v1/realtime/*` (`:228` is `gpt-4o-transcribe`). Live Supabase secrets cannot be verified locally; relies on vault `projects/ingleezy.md` (2026-12-01). |
| W11 | Model ids hardcoded outside the registry; `curriculum-chat` keys on `anthropic/claude-sonnet-4-5`. **checked (that key)** | `supabase/functions/curriculum-chat/index.ts:42,47,586-587`; `free-chat:99`; `generate-story:145`; `culture-guide:13`; `ai-resegment-transcript:252`; `process-approved-video:1380` | **Confirmed** (`curriculum-chat` also hardcodes `:47,586-587`). |
| W12 | Dead Arabic-side code: `useCamelAnalysis`, `useFarasa` (tests only), `conversation-practice` (no caller), `WEEKLY_GOALS`, the tashkil toggle | `src/hooks/useCamelAnalysis.ts`; `src/hooks/useFarasa.ts`; `supabase/functions/conversation-practice/index.ts`; `src/config.ts:123`; `src/components/settings/DisplayPrefsEditor.tsx:11` (`src/pages/Settings.tsx:496`) | **Corrected.** `WEEKLY_GOALS` is at `src/config.ts:123` (not `src/lib/config.ts`); tashkil toggle is at `src/components/settings/DisplayPrefsEditor.tsx:11` (rendered at `Settings.tsx:496`). `useCamelAnalysis`, `useFarasa` (tests only) and `conversation-practice` (no frontend caller) confirmed. |
| W13 | Chrome Arabic mixes registers (see D2) | `src/lib/strings.ts`, `src/data/loadingMessages.ts`, `src/App.tsx:176-177`, `index.html:31-32,36,48`, `src/pages/Onboarding.tsx` | **Confirmed & expanded.** `strings.ts` mixes MSA (`:62-86`) and Gulf (`:101-136`); grep across `src/` finds **76 non-test files** with Gulf/Egyptian colloquial UI strings (e.g. `ChatTab.tsx`, `ReadingPractice.tsx`, `SetPhrasesPractice.tsx`, `DailyChallenge.tsx`, `Learn.tsx`, `MyWords.tsx`, `Settings.tsx`, `StoryPlayer.tsx`, `Talk.tsx`, `Library.tsx`, `ErrorBoundary.tsx`, `pageHints.ts`). |
| W14 | **Added (missed by plan):** `useAzureTTS` routes Gulf learners (the default dialect) to `munsit-tts` (Arabic voice) even when callers pass `voice: "en-US-JennyNeural"` without `dialect: "English"`. Also `SoundSpotlight` and `vocabularyAudioContext` route through Gulf/Munsit with no English voice. | `src/hooks/useAzureTTS.ts:107-108,129,147`; callers `ReviewAudioCard.tsx:50-57`, `ReviewClozeCard.tsx:83-93`, `MyWordsReview.tsx:428-434`, `MyPhrasesReview.tsx:89-95`, `Mistakes.tsx:79-84`; `SoundSpotlight.tsx:35-39`; `vocabularyAudioContext.ts:148-161` | **Added.** Fold into Step 5: when `voice` starts with `en-` (or `dialect: "English"`), bypass Munsit and route to `azure-tts`; fix `SoundSpotlight` and `vocabularyAudioContext`. |
| W15 | **Added (missed by plan):** Three English-speaking edge functions require `DEEPGRAM_API_KEY` with **no** `_shared/geminiTranscribe.ts` fallback (unlike `deepgram-transcribe` and `process-english-video`), so they 500 on Ingleezy's Gemini-only key. | `supabase/functions/practice-sentence-coach/index.ts:185-186`; `score-set-phrase-voice/index.ts`; `score-shadow-attempt/index.ts` | **Added.** Slated for Step 12 (or follow-up). |

### English gaps for Arabic speakers

Covered already: p/b, f/v, ship/sheep and the other short-vowel pairs, clusters, articles,
dropped "to be", prepositions, calques, adjective order, third-person -s
(`src/data/englishSounds.ts`, `supabase/functions/_shared/englishPromptCore.ts:38-131`, CEFR `:137-143`).

Not found anywhere:

| # | Gap | Where it would go | Verdict |
| --- | --- | --- | --- |
| G1 | Schwa and word stress (`grep -i "schwa\|stress" src/data/englishSounds.ts` prints nothing, **checked**) | new stops in `src/data/englishSounds.ts` | **Confirmed.** `src/data/englishSounds.ts` (640 lines) has 0 matches for `schwa` or `stress`. |
| G2 | Tenses as a targeted item, above all present perfect vs past simple (Arabic has no perfect) | `supabase/functions/_shared/grammarTaxonomy.ts:28-40`, `src/lib/grammarCategories.ts:41`, `grammar-drill/index.ts`, `englishPromptCore.ts:37-131` | **Corrected (nuance + exact paths).** `src/lib/grammarCategories.ts:41` already has generic `"verb-conjugation"` ("Verb Tenses"), backed by `supabase/functions/_shared/grammarTaxonomy.ts:28-40` (imported by `record-grammar-outcome/index.ts:23`), but neither `grammarTaxonomy.ts` nor `englishPromptCore.ts:37-131` targets **present perfect vs past simple**. |
| G3 | Phrasal verbs: only CEFR guidance in a prompt, no drill | `grammarTaxonomy.ts`, `grammarCategories.ts`, `grammar-drill/index.ts`, `supabase/functions/seed-set-phrases/index.ts` | **Confirmed (exact paths).** `phrasal verbs` appears only in `CEFR_GUIDANCE` (`englishPromptCore.ts:140-141`); no category in `grammarTaxonomy.ts`/`grammarCategories.ts`, no phrasal-verb set in `seed-set-phrases/index.ts`. |
| G4 | Capitalisation and punctuation (Arabic has no capitals; comma and question mark are different characters) | `supabase/functions/writing-coach/index.ts:84-97,190`, `englishPromptCore.ts`, `supabase/functions/_shared/transferErrorDetector.ts` | **Confirmed & expanded.** `writing-coach/index.ts:190` explicitly suppresses flagging missing capitals/punctuation and its error enum (`:84-97`) lacks them; `supabase/functions/_shared/transferErrorDetector.ts` (not `src/lib/`) harvests case-insensitive patterns, so detecting lowercase standalone `i`, uncapitalized sentence starts, and Arabic punctuation (`،`, `؟`, `؛`) needs explicit case-sensitive/Unicode checks there. |
| G5 | ~~Reading and writing left to right, letter names~~ | Dropped (D6) | **Dropped (D6).** |
| G6 | **Added (missed gap):** Minimal-pair auditory perception (`/p/-/b/`, `/f/-/v/`, `/ɪ/-/iː/`, `/ɛ/-/æ/`, `/tʃ/-/ʃ/`) — forced-choice ear training before production; `englishSounds.ts` teaches production only. | Pairs with Hikaya's `src/pages/PerceptionSounds.tsx` (H12) | **Added.** Slated for Step 12. |
| G7 | **Added (missed gap):** Auxiliary `do`-support in questions/negatives ("Why you went?", "I no like") and connected speech / silent letters. | `supabase/functions/_shared/englishPromptCore.ts` (and `englishSounds.ts`) | **Added.** Slated for Step 12 (or `do`-support rule alongside Step 11). |

### What Hikaya has that Ingleezy does not

| # | Hikaya piece | Where in `C:\dev\arabic-buddy` | Verdict |
| --- | --- | --- | --- |
| H1 | Security audit fixes of 2026-11 (`has_role` scoping, RLS), and PR #381's findings (paid functions with no daily cap, enumerable public buckets) | `docs/security-audit-2026-11.md` (PR #495 `98752134`, 127 files: `20261107120000_security_audit_hardening.sql` + 6 code WPs); `20261012130000_has_role_closed_to_anon.sql` (#451); `20261017130000_has_role_caller_only.sql` (#459) | **Corrected.** PR #381 (`c4ad8a47`) is only `docs/app-audit-2026-09-18.md`; the fixes live in PR #495 (1 migration + 6 code WPs: `_shared/{inputLimits,safeFetch,cors,usageCap,voiceBudget}.ts`, `placement-quiz`, `realtime-session-token`, TTS/ASR bounds, `src/lib/safeEmbedUrl.ts`, `AdminFeedback.tsx`, `public/_headers`) plus #451/#459 (`has_role`). In Ingleezy, `leaderboard_profiles` already has `security_invoker = true` (`20260529154932`), while `has_role` locks, D2/D3/D4/CHECKs and all #495 code fixes are missing. **Split Step 1 into 1a (migrations) and 1b (code hardening).** |
| H2 | FSRS-6 (Ingleezy is on FSRS-4.5, **checked** in both `src/lib/spacedRepetition.ts`), plus review styles: quiz ladder, audio card, lightning round, boss cards, offline and held-write signs | `src/lib/spacedRepetition.ts` (586L vs 317L), `src/test/spacedRepetition.test.ts`, `src/lib/fsrsFit.ts`, `src/hooks/useFsrs{Fit,Weights,Calibration}.ts`, `useReviewStyle.ts`, 32 files in `src/components/review/*`, 4 migrations (`20260902000000`, `20260902040000`, `20261009120000`, `20261011130000`) | **Confirmed (with 4 migrations).** Hikaya's `spacedRepetition.ts` is a pure export superset of Ingleezy's. **Explicitly split Step 10 into 10a (scheduler + tests) and 10b (review styles + FSRS fit/log + 4 migrations).** |
| H3 | Feed as home, dashboard at `/today`, swipe to the chooser | `src/pages/Feed.tsx`, `src/pages/Index.tsx`, `src/hooks/useSwipeSurfaces.ts` | **Corrected.** Ingleezy already has `Feed.tsx`, `Index.tsx`, and `useSwipeSurfaces.ts`; only routing (`src/App.tsx:229-232`), `src/components/shell/AppDock.tsx:37-64`, `src/pages/Library.tsx`, and `src/test/routeReachability.test.ts` need flipping. (Keep Ingleezy's own dock and look per D1.) |
| H4 | One Ask page with modes; one Play page with tabs; one Progress page with tabs; old addresses still resolve | `plans/2026-11-06-tool-organisation.md`, `src/pages/{Ask,Play,Progress}.tsx`, `src/components/ask/*`, `src/components/play/RouteTabs.tsx`, `src/lib/askMode.ts` | **Confirmed (exact paths).** Ingleezy's separate doors include `src/pages/VocabBattles.tsx` (`/battles`) and `src/pages/LearningAnalytics.tsx` (`/analytics`), and Ingleezy intentionally has no `DialectCompare`/`MsaBridge`. |
| H5 | Debrief after a clip and a daily recap: tutor-led step sessions | `supabase/functions/video-debrief/index.ts`, `daily-recap/index.ts`, `src/pages/{VideoDebrief,Recap}.tsx`, `src/lib/{videoDebrief,recap}.ts`, `src/hooks/{useVideoDebrief,useRecap}.ts`, `src/components/debrief/*`, `src/components/discover/VideoDebriefCard.tsx`, `src/components/recap/RecapNudge.tsx`, migrations `20261004120000`, `20261005120000` | **Corrected.** Function is `video-debrief` (not `debrief`), plus `VideoDebrief.tsx` and 2 DB migrations. Reordered to Wave 5 to avoid file collisions on `DiscoverVideo.tsx`, `Index.tsx`, `App.tsx`. |
| H6 | Video page fitted to one phone screen; slow-listen; on-screen-text panel; chunk capture to phrases | `src/pages/DiscoverVideo.tsx`, `src/components/discover/OnScreenTextPanel.tsx`, `src/lib/onScreenText.ts`, `src/lib/transcriptChunks.ts` | **Corrected.** Both repos already share `max-h-[min(72vh,calc(100dvh-13rem))]` (Hikaya `:1054`, Ingleezy `:955`; `12.5rem` title-bar move in Hikaya's plan never landed on `f7909f41`). Missing in Ingleezy: TikTok slow-listen (`:659-664,1608-1661,2124-2172`), `OnScreenTextPanel`, and `transcriptChunks.ts` chunk capture. (Step 12.) |
| H7 | Gemini Live voice engine and the engine picker | `src/hooks/useGeminiLive.ts`, `src/lib/geminiLive*.ts`, `supabase/functions/_shared/liveVoiceCore.ts`, `src/components/assistant/VoiceEnginePicker.tsx` | **Confirmed.** Take if W10 is true (Step 12). |
| H8 | Path unlocks (clips open at 60 known words, Discover at 150) | `src/lib/pathProgress.ts`, `src/components/path/PathProgressCard.tsx`, `src/hooks/useKnownWords.ts` | **Confirmed.** Later, after the curriculum exists (D4). |
| H9 | Loading, empty and error states: page skeleton, named error boundary per route, deck-load-failed, offline deck, query-failure toast | `src/components/ui/skeleton-page.tsx`, `src/components/review/{DeckLoadFailed,OfflineDeck}.tsx`, `src/lib/queryFailureToast.ts` | **Corrected.** Ingleezy already has `skeleton-page.tsx` (89L vs Hikaya 197L) and named `<ErrorBoundary name="...">` per route in `App.tsx`. Missing: `DeckLoadFailed`, `OfflineDeck`, `queryFailureToast`, and extra skeleton variants. (Step 12.) |
| H10 | XP cap and quiz hardening (phases 14-15), weekly goals, monologue fluency trend | `src/lib/xpAward.ts`, `supabase/functions/{score-monologue,monologue-prompts}/index.ts`, `src/pages/Monologue.tsx`, `src/hooks/useMonologueRecorder.ts`, `src/lib/monologueTasks.ts`, migrations `20261011120000`, `20261017120000` | **Corrected.** No `useWeeklyGoal.ts` hook exists in Hikaya; weekly XP reset + achievement grants are migrations. Take XP cap/hardening + monologue later (Step 12). |
| H11 | `camera-words`: photo to words | `supabase/functions/camera-words/index.ts`, `src/pages/Camera.tsx` | **Confirmed.** Later (Step 12). |
| H12 | **Added (missed in Hikaya):** Minimal-pair auditory perception trainer (pairs with G6) | `src/pages/PerceptionSounds.tsx`, `src/hooks/usePerceptionProgress.ts` | **Added.** Slated for Step 12. |
| H13 | **Added (missed in Hikaya):** C-test proficiency check | `src/pages/CTest.tsx`, `src/lib/cTest.ts` | **Added.** Slated for Step 12. |
| H14 | **Added (missed in Hikaya):** Fossilized-mistake drill + error extractor | `supabase/functions/mistake-drill/index.ts`, `extract-learner-errors/index.ts` | **Added.** Slated for Step 12. |
| H15 | **Added (missed in Hikaya):** Free-form chunk-in-situation speaking coach (swap Munsit ASR for English ASR) | `supabase/functions/practice-chunk-coach/index.ts` | **Added.** Slated for Step 12. |
| H16 | **Added (missed in Hikaya):** Word Clips (one word across real native clips) | `src/pages/WordClips.tsx`, `supabase/functions/{mine-clip-candidates,verify-clip-candidate,publish-verified-clips}/index.ts` | **Added.** Slated for Step 12. |
| H17 | **Added (missed in Hikaya):** Web Share Target + Add sheet + visual leech mnemonics | `src/pages/{Share,Add}.tsx`, `src/lib/shareRouting.ts`; `src/components/review/MnemonicImagePanel.tsx`, `supabase/functions/generate-mnemonic-image/index.ts` | **Added.** Slated for Step 12. |

**Not to take:** the Arabic brain, dialect lexicon and checkers' screen, MSA-leak detection,
dialect switching and accents, harakat, roots, the alphabet journey as built, the MSA bridge,
Munsit/Fanar/Farasa/CAMeL, the Lahja palette and fonts, Majlis/Sadu/Najdi/Mashrabiya frames and
dialect dances (the hub rule: no heritage motifs), Hikaya's dock, the Cloudflare Worker hosting of
functions, Bible reading.

## Waves (verified disjoint by file)

- **Wave 1 (parallel):** `1a`, `2`, `3`, `4`, `10a`, `11`
- **Wave 2 (parallel, after Wave 1 merges):** `1b`, `5`, `6a`
- **Wave 3 (parallel, after Wave 2 merges):** `7`, `10b`
- **Wave 4 (sequential, after Wave 3 merges):** `8`
- **Wave 5 (sequential, after Wave 4 merges):** `9`
- **Wave 6 (final sweep, after Wave 5 merges):** `6b`

## Steps

One step per session. Each ends when its check passes and its box is ticked in the same commit.
Every step: its own branch, a PR, never a push to `main`. Checks that every step runs:
`npm run typecheck`, `npm run lint:ratchet`, `npm run test:coverage`; steps that touch
`supabase/functions` add `npm run test:edge`.

- [x] **0. Plan check.** `model: argon` (or Antigravity). Re-read every row above that is not
  marked checked, in both repos. Output: this file edited in place, each row marked confirmed or
  corrected with the line, steps reordered or split where a fact changed. No code. Done when
  every row carries a verdict. Stop: any row that cannot be confirmed either way.
- [x] **1a. Security parity — DB/RLS migrations (H1).** `model: claude`. **Split from Step 1 (Wave 1, Risk tier: `critique` skill, Daniel merges).**
  List each DB/RLS fix in Hikaya's `20261107120000_security_audit_hardening.sql`, `20261012130000_has_role_closed_to_anon.sql`, and `20261017130000_has_role_caller_only.sql`; note which already exist in Ingleezy (e.g. `leaderboard_profiles` already has `security_invoker = true`), and port the missing ones (`has_role` locks, storage listing policies, `listen_episodes` / `review_streaks` / `vocab_battles`, CHECK constraints) as new migrations. Files: new `supabase/migrations/*.sql`, `src/test/migrationReplay.test.ts`. Do not touch: any existing migration file.
  Check: migration replay in CI passes; a test per ported policy. Stop: a fix that needs data Ingleezy does not have.
- [x] **1b. Security parity — edge & frontend hardening (H1).** `model: claude`. **Split from Step 1 (Wave 2, after 1a merges, Risk tier: `critique` skill, Daniel merges).**
  Port Hikaya PR #495's non-DB work packages (WPs 2–7): `_shared/inputLimits.ts`, `_shared/safeFetch.ts`, `_shared/cors.ts`, `_shared/usageCap.ts`, `_shared/voiceBudget.ts`, `placement-quiz`, `realtime-session-token`, TTS/ASR bounds, `src/lib/safeEmbedUrl.ts` (`DiscoverVideo.tsx`, `AdminVideoForm.tsx`), `AdminFeedback.tsx`, `public/_headers`. Check: Deno edge tests + unit tests for `inputLimits`, `safeFetch`, `safeEmbedUrl`, `voiceBudgetCore`.
- [x] **2. Speech goes to English ASR (W1).** `model: pro`. **Stands (Wave 1, corrected target).**
  Files: `src/pages/ConversationSimulator.tsx`, `src/pages/ConversationSimulator.test.tsx`. Push-to-talk calls `supabase/functions/deepgram-transcribe` with multipart `FormData` (`audio` + `language="en"`, using Deepgram with Gemini fallback), instead of `munsit-transcribe`. Check: a test that asserts `munsit-transcribe` is not invoked and `deepgram-transcribe` receives `language="en"`.
- [x] **3. Flip the two Arabic prompts (W2, W3) and the referral text (W4).** `model: claude`. **Stands (Wave 1, needs native read).**
  Files: `supabase/functions/generate-mnemonic/index.ts`, `supabase/functions/generate-word-jingle/index.ts`, `supabase/functions/_test/jingle_test.ts`, `supabase/functions/_test/mnemonic_test.ts`, `src/components/social/ReferralCard.tsx`, `src/components/social/ReferralCard.test.tsx`. Mnemonic: for an Arabic speaker memorising an English word, written in the learner's dialect, anchored on the sound of the English. Jingle: sung in English, repeats the English word, no tashkeel. Referral: Arabic, "أتعلم الإنجليزية". Check: Deno prompt tests assert no "Arabic word" and no "tashkeel" in either system prompt; unit test on `ReferralCard`. Needs a native read of the Arabic.
- [x] **4. One dialect list (W5).** `model: flash`. **Stands (Wave 1).**
  Files: `src/config.ts`, `src/pages/Settings.tsx`, `src/pages/Onboarding.tsx`, `src/test/dialectPicker.test.tsx`. One exported list (Gulf, Egyptian, Yemeni; D5) used by Settings and Onboarding; a learner whose saved dialect is a Gulf country maps to Gulf; `text-left` becomes `text-start`. Check: a test that both screens render the same options.
- [x] **5. Close the Arabic-only doors & fix English TTS routing (W6, W7, W8, W9, W14).** `model: pro`. **Stands & expanded with W14 (Wave 2, after Wave 1 merges).**
  Files: `src/hooks/useAzureTTS.ts` (+ test), `src/components/learn/SoundSpotlight.tsx` (+ test), `src/lib/vocabularyAudioContext.ts`, `src/components/learn/QuizCard.tsx` (+ tests), `src/components/design-system/VocabularyCard.tsx` (+ test), `src/pages/Curriculum.tsx` (redirect `/curriculum` inside the component so `App.tsx` is untouched), `src/pages/Learn.tsx`, `src/pages/MeHub.tsx`, `src/pages/PronunciationPractice.tsx`, `src/test/routeReachability.test.ts`, e2e spec. Quiz and vocabulary cards speak the English word in an English voice (`useAzureTTS` bypasses Munsit when `voice` starts with `en-` or `dialect: "English"`). Path tile stays locked "قريباً" and `/curriculum` sends a learner back to `/library` until the curriculum exists (D4; admin curriculum tools untouched). `/transcribe` and Native feedback links hidden, routes kept (D3). Check: unit + e2e by role and name that the links are gone and the audio requests carry English text/voice.
- [x] **6a. One register for shared chrome & meta tags (W13).** `model: claude`. **Split from Step 6 (Wave 2, after Wave 1 merges, needs native read).**
  Simple MSA everywhere (D2) in shared chrome and metadata. Files: `index.html`, `src/lib/strings.ts`, `src/data/loadingMessages.ts`, `src/test/loadingMessages.test.ts`, `src/lib/pageHints.ts`, `src/App.tsx` (lines 159, 176–177 only), `src/components/ErrorBoundary.tsx`, `src/hooks/useSmartNotifications.ts`. Check: `loadingMessages.test.ts`; native speaker reads the diff.
- [x] **6b. One register for page & component chrome sweep (W13).** `model: claude`. **Split from Step 6 (Wave 6, after Wave 5 merges, needs native read).**
  Convert the remaining ~65 page/component files with colloquial Gulf/Egyptian UI strings (`ChatTab.tsx`, `ReadingPractice.tsx`, `SetPhrasesPractice.tsx`, `DailyChallenge.tsx`, `Learn.tsx`, `MyWords.tsx`, `Settings.tsx`, `StoryPlayer.tsx`, `Talk.tsx`, `Library.tsx`, etc.) to simple MSA (D2) after Steps 5, 7, 8, 9, 10b finish their layout changes. Check: colloquial-tell grep sweep clean on chrome; native speaker reads the diff. **Done 2026-12-04:** ~460 strings in 87 files; the guard in `src/test/loadingMessages.test.ts` now scans every page and component (admin excluded); review list for the native read in `plans/2026-12-04-msa-6b-native-review.md`.
- [x] **7. Feed as home (H3).** `model: claude`. **Stands (Wave 3, after Wave 2 merges).**
  Decided yes (D1). Files: `src/App.tsx`, `src/components/shell/AppDock.tsx`, `src/pages/Feed.tsx`, `src/pages/Index.tsx`, `src/pages/Library.tsx`, `src/hooks/useSwipeSurfaces.ts`, `src/test/support/routes/manifest.ts`, `src/test/routeReachability.test.ts`, e2e specs. `/` is the feed for signed-in learners, the dashboard moves to `/today`, the dock's first tab follows. Signed-out stays the landing page. Check: e2e for both states; every old address still resolves.
- [x] **8. Fewer doors (H4).** `model: claude`. **Stands (Wave 4, sequential after Step 7 merges).**
  Files: new `src/pages/{Ask,Play,Progress}.tsx`, `src/components/ask/*`, `src/components/play/RouteTabs.tsx`, `src/lib/askMode.ts`; wrappers in `HowDoISay.tsx`, `Translate.tsx`, `SavedTranslations.tsx`, `CultureGuide.tsx`, `VocabGames.tsx`, `DailyChallenge.tsx`, `VocabBattles.tsx`, `Profile.tsx`, `LearningAnalytics.tsx`, `Mistakes.tsx`; modified `src/App.tsx`, `src/pages/MeHub.tsx`, `src/pages/Talk.tsx`, `src/lib/surfaces.ts`, `src/lib/pageHints.ts`, `src/lib/pageAiContext.ts`, `src/test/support/routes/manifest.ts`, `src/test/routeReachability.test.ts`, e2e specs. Ask, Play and Progress pages on Hikaya's pattern (omitting `DialectCompare`/`MsaBridge`), old routes rendering the matching tab. Do not touch: the dock's four tabs. Check: an e2e that each old address lands on the right tab.
- [x] **9. Debrief and recap (H5).** `model: claude`. **Stands, corrected & reordered to Wave 5 (after Wave 4 merges, Risk tier: `critique` skill, Daniel merges).**
  Reordered from Wave 2 because it touches `DiscoverVideo.tsx` (1b), `Index.tsx` (7), and `App.tsx`/`manifest.ts`/`pageHints.ts`/`pageAiContext.ts`/`routeReachability.test.ts` (6a, 7, 8). Port `video-debrief` + `daily-recap` edge functions with English-target prompts built on `englishPromptCore.ts`, `VideoDebrief.tsx`, `Recap.tsx`, `src/lib/{videoDebrief,recap}.ts`, `src/hooks/{useVideoDebrief,useRecap}.ts`, `src/components/debrief/*`, `VideoDebriefCard.tsx`, `RecapNudge.tsx`, and 2 new DB migrations (`video_study_guides`/`video_word_lookups`, `learner_recaps`). Check: Deno tests on the prompts; migration replay; e2e that finishing a clip offers the debrief.
- [x] **10a. FSRS-6 scheduler (H2).** `model: claude`. **Split from Step 10 (Wave 1, Risk tier: `critique` skill, Daniel merges).**
  Files: `src/lib/spacedRepetition.ts`, `src/test/spacedRepetition.test.ts`. Port Hikaya's FSRS-6 scheduler (export superset of Ingleezy's FSRS-4.5) and its unit tests first, alone. Check: Hikaya's scheduler tests pass unchanged against the ported file; no interval of zero.
- [x] **10b. FSRS-6 review styles, calibration & review log (H2).** `model: claude`. **Split from Step 10 (Wave 3, parallel with Step 7, after 10a & Wave 2 merge, Risk tier: `critique` skill, Daniel merges).**
  Files: 4 new migrations (`review_log`, `profile_fsrs_weights`, `profile_review_style`, `saved_decks_review_log`), `src/lib/fsrsFit.ts`, `src/hooks/useFsrs{Fit,Weights,Calibration}.ts`, `useReviewStyle.ts`, `src/components/review/*`, `src/pages/{Review,MyWordsReview,MyPhrasesReview,Settings}.tsx`. Check: migration replay + unit/component tests for review styles and calibration.
- [x] **11. Teach the gaps (G1 to G4).** `model: claude`. **Stands (Wave 1, corrected file list, needs native read).**
  Files: `src/data/englishSounds.ts` (+ test), `supabase/functions/_shared/grammarTaxonomy.ts`, `src/lib/grammarCategories.ts`, `supabase/functions/grammar-drill/index.ts`, `supabase/functions/_shared/englishPromptCore.ts`, `supabase/functions/seed-set-phrases/index.ts`, `supabase/functions/writing-coach/index.ts`, `supabase/functions/_shared/transferErrorDetector.ts`, `src/test/transferErrorDetector.test.ts`, `supabase/functions/_test/writing_coach_test.ts`. Schwa and stress stops with Arabic mouth notes; a present-perfect category and rule; a phrasal-verb category/drill/set-phrase group; capitals and punctuation (`،`, `؟`, `؛`, lowercase `i`, sentence starts) in the writing coach and the transfer detector. Check: a unit test per new rule with one Arabic-speaker error it must flag. Needs a native read of the Arabic notes.
- [ ] **12. Later, each its own plan:** the English curriculum (D4: none exists; Daniel sets the
  syllabus before anyone builds), live voice on Gemini (W10, H7), Gemini ASR fallback on
  `practice-sentence-coach` / `score-set-phrase-voice` / `score-shadow-attempt` (W15),
  the video-page diff (H6: slow-listen, `OnScreenTextPanel`, `transcriptChunks`), state components
  (H9), XP cap & monologue fluency (H10), registry clean-up and dead code (W11, W12), path unlocks
  (H8, after the curriculum), camera words (H11), minimal-pair perception (`PerceptionSounds`,
  G6/H12), `do`-support & connected speech (G7), C-test (H13), fossilized-mistake drill (H14),
  chunk-in-situation coach (H15), Word Clips (H16), Web Share Target / Add sheet / mnemonic
  images (H17).

## Stops for the whole plan

- Anything that sends, charges or deletes; any change to auth or RLS outside step 1.
- A fact in "State today" that turns out false: fix the row, then re-plan the step, do not build
  round it.
- The same check failing twice: stop and hand it to the other model family with both outputs.
- Never copy a Hikaya file whole. Port the behaviour into Ingleezy's own components, tokens
  (graphite, red, Inter Tight and Readex Pro) and Arabic-first RTL chrome.
