# Take Hikaya's bones, fix what is wrong for an Arabic speaker learning English

Written 2026-12-03, Claude Code (Fable 5.2), from Ingleezy `95ad988` and Hikaya
(`C:\dev\arabic-buddy`) `f7909f41`. **DRAFT. Nothing here has been run, and no step may run
until the plan check below is done and Daniel has answered the decisions.**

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

| # | Fact | Where |
| --- | --- | --- |
| W1 | Push-to-talk in the conversation simulator sends the learner's English speech to an Arabic ASR. **checked** | `src/pages/ConversationSimulator.tsx:225` (`munsit-transcribe`) |
| W2 | The mnemonic prompt is "helping English speakers memorize ${dialect} Arabic". **checked** | `supabase/functions/generate-mnemonic/index.ts:32`; caller `LeechHelperPanel.tsx:81` |
| W3 | The word jingle is sung in Arabic with tashkeel and teaches the Arabic word. **checked** | `supabase/functions/generate-word-jingle/index.ts:76,88`; caller `MyWordsReview.tsx:457` |
| W4 | The referral share text is English and says "I'm learning spoken Arabic". **checked** | `src/components/social/ReferralCard.tsx:75-76` |
| W5 | Two dialect pickers disagree: Settings has Gulf countries and no Yemeni, onboarding has Gulf / Egyptian / Yemeni. Settings buttons are `text-left` in an RTL screen. **checked** | `src/pages/Settings.tsx:29-38,353,379`; `src/pages/Onboarding.tsx:29-36` |
| W6 | The lesson quiz reads the Arabic word aloud (`text: word.word_arabic`), not the English one. **checked that the line exists; not that the English is never spoken** | `src/components/learn/QuizCard.tsx:50`; same pattern reported in `src/components/design-system/VocabularyCard.tsx:54` |
| W7 | Library's path tile is locked "قريباً" while `/curriculum` is routed. **checked (the label)** | `src/pages/Library.tsx:117-131` |
| W8 | `/transcribe` runs Arabic ASR then `analyze-gulf-arabic`, with English toasts; linked from Me and Pronunciation | `src/pages/Transcribe.tsx:578-755,589,905`; `MeHub.tsx:59`; `Pronunciation.tsx:459` |
| W9 | Native feedback says "write something in dialect" and queues to `dialect_native_reviews`. **checked (the comment)** | `src/pages/NativeFeedback.tsx:33,156` |
| W10 | The live tutor call asks OpenAI for `gpt-realtime-2`, and the hub says the project has only a Google AI Studio key. If so the call cannot connect | `supabase/functions/realtime-session-token/index.ts:25,228`; vault `projects/ingleezy.md` decision 2026-12-01 |
| W11 | Model ids hardcoded outside the registry; `curriculum-chat` keys on `anthropic/claude-sonnet-4-5`. **checked (that key)** | `supabase/functions/curriculum-chat/index.ts:42`; also `free-chat:99`, `generate-story:145`, `culture-guide:13`, `ai-resegment-transcript:252`, `process-approved-video:1380` |
| W12 | Dead Arabic-side code: `useCamelAnalysis`, `useFarasa` (tests only), `conversation-practice` (no caller), `WEEKLY_GOALS`, the tashkil toggle | `src/hooks/`, `src/lib/config.ts:123`, `src/components/**/DisplayPrefsEditor.tsx:11` |
| W13 | Chrome Arabic mixes registers (see D2) | `src/lib/strings.ts`, `src/data/loadingMessages.ts`, `src/App.tsx:177`, `index.html` meta, `Onboarding.tsx` |

### English gaps for Arabic speakers

Covered already: p/b, f/v, ship/sheep and the other short-vowel pairs, clusters, articles,
dropped "to be", prepositions, calques, adjective order, third-person -s
(`src/data/englishSounds.ts`, `supabase/functions/_shared/englishPromptCore.ts:38-140`).

Not found anywhere:

| # | Gap | Where it would go |
| --- | --- | --- |
| G1 | Schwa and word stress (`grep -i "schwa\|stress" src/data/englishSounds.ts` prints nothing, **checked**) | new stops in `src/data/englishSounds.ts` |
| G2 | Tenses as a targeted item, above all present perfect vs past simple (Arabic has no perfect) | `src/lib/grammarCategories.ts`, `grammar-drill`, an interference rule in `englishPromptCore.ts` |
| G3 | Phrasal verbs: only CEFR guidance in a prompt, no drill | grammar category plus a set in set-phrases |
| G4 | Capitalisation and punctuation (Arabic has no capitals; comma and question mark are different characters) | `writing-coach` prompt, an interference rule, `transferErrorDetector.ts` |
| G5 | ~~Reading and writing left to right, letter names~~ | Dropped (D6) |

### What Hikaya has that Ingleezy does not

| # | Hikaya piece | Where in `C:\dev\arabic-buddy` | Verdict |
| --- | --- | --- | --- |
| H1 | Security audit fixes of 2026-11 (`has_role` scoping, RLS), and PR #381's findings (paid functions with no daily cap, enumerable public buckets) | `docs/security-audit-2026-11.md`, the migrations it names | **Take first.** Ingleezy forked before them, so it very likely has the same holes |
| H2 | FSRS-6 (Ingleezy is on FSRS-4.5, **checked** in both `src/lib/spacedRepetition.ts`), plus review styles: quiz ladder, audio card, lightning round, boss cards, offline and held-write signs | `src/lib/spacedRepetition.ts`, `useFsrsFit`, `src/components/review/*` | Take. Cheapest now: nobody has signed up, so there is no deck to migrate |
| H3 | Feed as home, dashboard at `/today`, swipe to the chooser | `src/pages/Feed.tsx`, `src/pages/Index.tsx`, `useSwipeSurfaces` | Take the idea (D1); keep Ingleezy's own dock and look |
| H4 | One Ask page with modes; one Play page with tabs; one Progress page with tabs; old addresses still resolve | `plans/2026-11-06-tool-organisation.md`, `src/pages/Ask.tsx`, `Play.tsx`, `Progress.tsx` | Take. Ingleezy still has `/how-do-i-say`, `/translate`, `/culture-guide`, and `/vocab-games`, `/daily-challenge`, `/battles`, and `/profile`, `/analytics`, `/mistakes` as separate doors |
| H5 | Debrief after a clip and a daily recap: tutor-led step sessions | `src/lib/videoDebrief.ts`, `src/lib/recap.ts`, `src/pages/Recap.tsx`, functions `debrief`, `daily-recap`, `RecapNudge` | Take. It is the lesson that turns a watched clip into learned words; Ingleezy has no such page |
| H6 | Video page fitted to one phone screen; slow-listen; on-screen-text panel; chunk capture to phrases | `src/pages/DiscoverVideo.tsx` and the plan in H4 | Check each against Ingleezy's `DiscoverVideo.tsx`, take what is missing |
| H7 | Gemini Live voice engine and the engine picker | `src/hooks/useGeminiLive.ts`, `VoiceEnginePicker` | Take if W10 is true: it runs on the key Ingleezy has |
| H8 | Path unlocks (clips open at 60 known words, Discover at 150) | `src/lib/pathProgress.ts`, `components/path/PathProgressCard.tsx` | Later, after the curriculum exists (D4); thresholds must come from English placement, not be copied |
| H9 | Loading, empty and error states: page skeleton, named error boundary per route, deck-load-failed, offline deck, query-failure toast | `src/components/ui/skeleton-page`, `review/DeckLoadFailed`, `OfflineDeck`, `src/lib/queryFailureToast.ts` | Diff against Ingleezy, take what is missing |
| H10 | XP cap and quiz hardening (phases 14-15), weekly goals, monologue fluency trend | `src/lib/xpAward.ts`, `score-monologue` | Take XP cap and hardening; the rest later |
| H11 | `camera-words`: photo to words | function `camera-words`, `/camera` | Later. Fits English well and is Gemini-only |

**Not to take:** the Arabic brain, dialect lexicon and checkers' screen, MSA-leak detection,
dialect switching and accents, harakat, roots, the alphabet journey as built, the MSA bridge,
Munsit/Fanar/Farasa/CAMeL, the Lahja palette and fonts, Majlis/Sadu/Najdi/Mashrabiya frames and
dialect dances (the hub rule: no heritage motifs), Hikaya's dock, the Cloudflare Worker hosting of
functions, Bible reading.

## Steps

One step per session. Each ends when its check passes and its box is ticked in the same commit.
Every step: its own branch, a PR, never a push to `main`. Checks that every step runs:
`npm run typecheck`, `npm run lint:ratchet`, `npm run test:coverage`; steps that touch
`supabase/functions` add `npm run test:edge`.

- [ ] **0. Plan check.** `model: argon` (or Antigravity). Re-read every row above that is not
  marked checked, in both repos. Output: this file edited in place, each row marked confirmed or
  corrected with the line, steps reordered or split where a fact changed. No code. Done when
  every row carries a verdict. Stop: any row that cannot be confirmed either way.
- [ ] **1. Security parity (H1).** `model: claude`. **Risk tier**: `critique` skill, Daniel
  merges. List each fix in Hikaya's audit, say for each whether Ingleezy's migrations already
  have it, port the missing ones as new migrations. Do not touch: any existing migration file.
  Check: migration replay in CI passes; a test per ported policy. Stop: a fix that needs data
  Ingleezy does not have.
- [ ] **2. Speech goes to English ASR (W1).** `model: pro`. Touch `ConversationSimulator.tsx`
  and its test. Push-to-talk calls the English path the practice coach already uses
  (`_shared/asrConfig.ts`, Deepgram with Gemini fallback). Check: a test that asserts the
  function invoked is not `munsit-transcribe`.
- [ ] **3. Flip the two Arabic prompts (W2, W3) and the referral text (W4).** `model: claude`.
  Mnemonic: for an Arabic speaker memorising an English word, written in the learner's dialect,
  anchored on the sound of the English. Jingle: sung in English, repeats the English word, no
  tashkeel. Referral: Arabic, "أتعلم الإنجليزية". Check: the Deno prompt tests assert no
  "Arabic word" and no "tashkeel" in either system prompt. Needs a native read of the Arabic.
- [ ] **4. One dialect list (W5).** `model: flash`. One exported list (Gulf, Egyptian, Yemeni; D5)
  used by Settings and Onboarding; a learner whose saved dialect is a Gulf country maps to Gulf; `text-left` becomes `text-start`. Check: a test that both screens render the
  same options.
- [ ] **5. Close the Arabic-only doors (W6, W7, W8, W9).** `model: pro`. Quiz
  and vocabulary cards speak the English word in an English voice. The path tile stays locked
  "قريباً" and `/curriculum` sends a learner back to the Library until the curriculum exists (D4;
  admin curriculum tools untouched). `/transcribe` and Native feedback links hidden, routes kept
  (D3). Check: e2e by role and name that
  the links are gone and the quiz audio request carries English text.
- [ ] **6. One register for the chrome (W13).** `model: claude`. Simple MSA everywhere (D2). Touch only
  string files and the meta tags. Check: none by machine; a native speaker reads the diff.
- [ ] **7. Feed as home (H3).** `model: claude`. Decided yes (D1). `/` is the feed for signed-in
  learners, the dashboard moves to `/today`, the dock's first tab follows. Signed-out stays the
  landing page. Check: e2e for both states; every old address still resolves.
- [ ] **8. Fewer doors (H4).** `model: claude`. Ask, Play and Progress pages on Hikaya's
  pattern, old routes rendering the matching tab. Do not touch: the dock's four tabs. Check: an
  e2e that each old address lands on the right tab.
- [ ] **9. Debrief and recap (H5).** `model: claude`. **Risk tier** for the two functions (they
  spend on AI): port with English-target prompts built on `englishPromptCore.ts`. Check: Deno
  tests on the prompts; e2e that finishing a clip offers the debrief.
- [ ] **10. FSRS-6 and review styles (H2).** `model: claude`. **Risk tier** (learner data).
  Port the scheduler and its tests first, alone; review styles in a second PR. Check: Hikaya's
  scheduler tests pass unchanged against the ported file; no interval of zero.
- [ ] **11. Teach the gaps (G1 to G4).** `model: claude`. Schwa and stress stops with Arabic
  mouth notes; a present-perfect category and rule; a phrasal-verb drill; capitals and
  punctuation in the writing coach and the transfer detector. Check: a unit test per new rule
  with one Arabic-speaker error it must flag. Needs a native read of the Arabic notes.
- [ ] **12. Later, each its own plan:** the English curriculum (D4: none exists; Daniel sets the
  syllabus before anyone builds), live voice on Gemini (W10, H7), the video-page diff
  (H6), state components (H9), XP cap (H10), registry clean-up and dead code (W11, W12), path
  unlocks (H8, after the curriculum), camera words (H11).

## Stops for the whole plan

- Anything that sends, charges or deletes; any change to auth or RLS outside step 1.
- A fact in "State today" that turns out false: fix the row, then re-plan the step, do not build
  round it.
- The same check failing twice: stop and hand it to the other model family with both outputs.
- Never copy a Hikaya file whole. Port the behaviour into Ingleezy's own components, tokens
  (graphite, red, Inter Tight and Readex Pro) and Arabic-first RTL chrome.
