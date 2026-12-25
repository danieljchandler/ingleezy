# The English curriculum: what to build (decision document)

Written 2026-12-05, Claude Code (Opus 5.5), for step 12 of `plans/2026-12-03-hikaya-adapt.md`
(D4: "no curriculum. We need to build it"). **Not a build.** Daniel picks a syllabus and answers
the questions in section 4; the build steps in section 5 then run.

> **Built 2026-12-25.** Daniel said to go with the recommendations. What was decided:
>
> 1. Starting learner: school-English adults, A1, listening before reading.
> 2. Syllabus: the recommended mix. 30 situations in three stages, each with can-do goals.
> 3. One English lesson set for every dialect (`dialect_module = 'All'`), glosses per dialect in
>    `vocabulary_words.glosses`, simple Arabic when a dialect has no form of its own.
> 4. Accents (no recommendation was given): mainly American, with British, Indian and Filipino
>    speakers where the learner meets them.
> 5. Situations (no recommendation was given): drafted in `curriculum/english/SYLLABUS.md`.
> 6. Who reads the Arabic: **still open.** Every lesson is stored as `review_status = 'unreviewed'`,
>    and the admin lesson page has a button to mark one as read.
>
> Lessons live in `curriculum/english/units/`. After changing one, run
> `node scripts/curriculum/build-seed.mjs`, which writes a new seed migration.
>
> Differences from the steps below. Word levels are checked with the open cefrpy list, because the
> Oxford 3000 is copyrighted. All three stages were written by hand rather than through
> `curriculum-chat`. Stages 2 and 3 have not been read by a native speaker either.

## 1. What the data model already supports

The shell is there. The data in it is wrong.

| Piece | Where | State for English |
|---|---|---|
| Stages with a CEFR label | `curriculum_stages` (`supabase/migrations/20260224000000_curriculum_restructure.sql:9-19`) | Usable. **The 6 seeded rows are Hikaya's Arabic stages** ("Read Arabic script, produce Gulf sounds", `:120-126`) and have to be replaced |
| Lessons with rich JSONB | `lessons` (`:52-76`): `cefr_target`, `unlock_condition` (free text), `lesson_sequence`, `flashcard_spec`, `real_world_prompts`, `sound_spotlight` | Usable. `status` (draft/published) added in `20260529150400_recover_untracked_schema.sql:95-96` |
| One lesson set per dialect | `lessons.dialect_module` (`20260816090000_recover_stranded_schema.sql:28-30`); `useLessons` filters on it (`src/hooks/useLessons.ts:36`) | **Wrong shape for English.** The English is the same for all three dialects; only the Arabic glosses differ. Kept as-is, every lesson is authored three times |
| Words in a lesson | `vocabulary_words.lesson_id` (`20260224000000…:109-114`); `word_english` = target, `word_arabic` = gloss (`RETARGET.md:229-232`) | Usable |
| Learner progress | `lesson_progress` (`20260726130000_lesson_progress.sql:12-28`); pure path logic in `src/lib/lessonPath.ts` (next-up, percent, resume) | Usable unchanged |
| Learner page | `src/pages/Curriculum.tsx` (soft gating, one "next up"); non-admins redirected to `/library` (`:72-86`); `/learn/:lessonId` and `/quiz/:lessonId` (`src/App.tsx:276-279`) | Works for admins today |
| Path tile | `src/pages/Library.tsx:137-152`, locked "قريباً" | Flip to a link when stage 1 is published |
| Concepts and mastery | `curriculum_concepts` (kind vocab/grammar/theme/scenario/phrase, `cefr_level`, `stage_id`), `content_concept_links`, `user_concept_mastery` (`20260503134531_…sql:4,16-30,47-53,67-80`) | Usable: the place to hang G1–G7 and can-do goals |
| Authoring | `curriculum-chat` drafts English lessons at a stage's CEFR, glosses in the learner's dialect, with a coverage planner (`supabase/functions/curriculum-chat/index.ts:530-540`, `_shared/coveragePlanner.ts:30-53`); xlsx import (`src/hooks/useLessonImport.ts:66-71`) | Usable. One-lesson-at-a-time chat; no batch seed |
| Grammar targets | `src/lib/grammarCategories.ts:40-49` (10 categories, incl. present-perfect and phrasal-verbs from step 11) | Usable |
| Clip feed ranking | `discover-feed`: CEFR distance + known-word overlap, sweet spot 80–95% (`supabase/functions/discover-feed/index.ts:196-240`) | **Probably keyed on the Arabic gloss**: known words come from `user_vocabulary.word_arabic` (`:130-131,159`), and video vocab is read `word_arabic` first (`:63`). Unverified against live rows; matters for option C |

Hikaya's newer pieces Ingleezy lacks (read only, `C:\dev\arabic-buddy`): `lessons.source_key`, `can_do`,
`grammar_notes`, `dialogue` (`supabase/migrations/20260905100000_curriculum_tracks_schema.sql:24-28`), a
per-word example sentence (`:36-38`), authored tracks compiled to a seed migration, and
`vocabulary_words.concept_key` + `lesson_audio` (`20261201120000_beginner_path.sql`). Its research
(`docs/curriculum-v2-2026-12/syllabus-design.md`) concludes: frames and chunks before noun sets, gate
clips by known-word coverage not level, hand-author only the first ~450 words and generate the rest
from clips.

## 2. Options

The premise difference from Hikaya: Hikaya's learner is a true zero in an unwritten dialect. Most
Ingleezy learners did years of school English and arrive at roughly A1–A2 on paper with weak
listening (that is a guess; the placement data would show it). So the hard problem is not word 1, it
is turning school English into ears for native speech. CEFR's own A1 listening descriptor requires
speech "very slowly and very clearly" and there is no Pre-A1 descriptor for overhearing at all
(CEFR Companion Volume 2018, as read in Hikaya's `syllabus-design.md` §3). A native clip is above A1
by definition, so every option needs a scaffold before clips carry the load.

### A. CEFR can-do units (A1 → B1)

~36 units, 12 per level, each one CEFR can-do statement ("can ask and answer simple questions about
where people live", A1). Vocabulary from the Oxford 3000, which tags each word A1–B2
([Oxford wordlists by CEFR](https://www.oxfordlearnersdictionaries.com/about/wordlists/cefr),
[Oxford 3000/5000](https://www.oxfordlearnersdictionaries.com/about/wordlists/oxford3000-5000));
grammar ordered by level.
- *Clips:* 3–5 per unit, chosen by `cefr_level`. *FSRS:* unit words enter review.
  *G1–G7:* placed by level (G2 present perfect at A2, G3 phrasal verbs at B1, G7 do-support at A1).
- *Effort:* medium. Lists exist; can-do statements are public. ~36 lessons × 3 if `dialect_module` stays.
- *Trade-off:* defensible and testable against placement, but it is the school syllabus they already
  failed with. Nothing about it is Gulf, Egyptian or Yemeni.

### B. Situation-led units for the learner's life

~30 units in 3 stages around situations an Arab adult meets in English: the expat clinic, the
pharmacy, the airport and immigration, the Indian/Filipino cashier, the delivery driver on the phone,
the office email, the job interview, the kid's school WhatsApp, a landlord. Each unit = one scenario
(`curriculum_concepts.kind = 'scenario'`), its chunks, one grammar point it needs, and a CEFR can-do
label for honesty.
- *Clips:* 4–6 mined per scenario (Gulf English accents, Indian English, US/UK). *FSRS:* chunks and
  words. *G1–G7:* each unit carries the transfer error its situation provokes (G7 "Why you went?" in
  the clinic, G4 capitals in the email unit, G6 /p/-/b/ in "parking/barking" at the airport).
- *Effort:* highest. Situations need writing and checking per country (a Riyadh clinic is not a Cairo
  one); clip mining for accented English is unproven in the pipeline.
- *Trade-off:* the strongest reason to open the app and the clearest product story. Weakest at
  coverage: situations under-teach the high-frequency glue that fills clips.

### C. Frequency and chunk-led, closed by the clip feed

The feed is the curriculum. A short authored on-ramp (~12 lessons, ~300 frames and chunks: "I'm
going to", "do you", "there is", "I've been") then generated packs: each pack = the next ~25 unknown
lemmas by frequency in the clip index, taught with the clips that contain them, gated at ≥90% known
or glossed (Hikaya's rule). Stages are coverage bands, not levels.
- *Clips:* everything. *FSRS:* every lemma from every pack. *G1–G7:* fixed drills triggered by
  `learner_errors`, not placed in units.
- *Effort:* lowest authoring, highest engineering: lemma index on English, fix the feed's gloss-keyed
  coverage, pack generator, native-review step.
- *Trade-off:* matches D1 ("the product is a clip with one word lit up") and scales without hand
  authoring. No visible "path" a learner can describe; weak on speaking and writing.

## 3. Recommendation

**B as the spine, built with C's machinery, labelled with A's can-do statements.** Concretely:
three stages (A1 Survive, A2 Manage, B1 Hold your own), ~10 situation units each, every unit
closing on 4–6 real clips of that situation, unit vocabulary checked against the Oxford 3000 level so
nothing above level slips in, and G1–G7 placed in the unit whose situation provokes them. Stage 1 is
hand-authored (10 units, native-read); stages 2–3 are drafted by `curriculum-chat` from a scenario
list and reviewed. Beyond B1 the feed takes over, as Hikaya's Discover does.

Why: the product's edge is the clip and the learner's own life, not a fourth CEFR textbook; but a
path with no level label cannot be placed into or sold. And one English lesson set with three gloss
columns, not three lesson sets (Q3), cuts the authoring by two thirds.

Risk I can't settle from here: whether the clip pipeline can find enough accented-English clips per
situation. Step 2 below tests it on two units before anything else is built.

## 4. Questions only Daniel can answer

1. **Who is the starting learner?** True zero (needs the alphabet-free but sound-first on-ramp) or
   school-English adult (start at A1 with listening)? Placement data would tell us if it exists.
2. **Which syllabus:** A, B, C, or the recommended B+C+A mix?
3. **One English lesson set with per-dialect glosses, or three dialect lesson sets** as today
   (`lessons.dialect_module`)? I recommend one.
4. **Whose English?** Which accents the clips must cover (US/UK only, or Gulf/Indian/Filipino English
   as heard in the Gulf).
5. **Situations list:** do you want to write or approve the ~30 scenarios yourself, or approve a draft?
6. **Who reads the Arabic** glosses and notes per dialect (the native read every step needs)?

## 5. Build steps once chosen

Plan format as in `plans/2026-12-03-hikaya-adapt.md`. Every step: own branch, PR, never `main`;
checks `npm run typecheck`, `npm run lint:ratchet`, `npm run test:coverage`; `npm run test:edge` when
`supabase/functions` changes. Written for the recommended option; A or C changes steps 4–6 only.

- [x] **1. Syllabus file.** `model: claude`. Files: new `curriculum/syllabus.json` (stages, units,
  can-do, scenario, chunks, grammar id, G-codes, CEFR), `src/test/syllabus.test.ts`. Do not touch:
  migrations. Check: test asserts every unit has a can-do, a grammar id from `grammarCategories.ts`,
  every G1–G4, G6, G7 code appears at least once, every word is in the Oxford 3000 at or below the
  unit's level (list vendored as a fixture). Stop: Daniel has not answered Q1–Q3.
- [ ] **2. Clip-yield probe.** *Not run: the live database cannot be reached from the cloud session. A lesson ends with matching clips when there are any and shows nothing otherwise.* `model: pro`. Files: new `scripts/curriculum/clipYield.ts` (read only).
  For two units, count candidate clips in `discover_videos` meeting the ≥90% known-or-glossed rule.
  Check: script prints per-unit counts. Stop: fewer than 4 clips for either unit; re-plan (back to A).
- [x] **3. Schema.** `model: claude` (Risk tier: migration, Daniel merges). Files: new migration
  replacing the six Arabic `curriculum_stages` rows, adding `lessons.source_key` (unique),
  `can_do`, `grammar_notes`, `dialogue`, per-dialect gloss columns or a gloss JSONB (per Q3),
  `vocabulary_words.example_english`; `src/integrations/supabase/types.ts`; `src/hooks/useLessons.ts`
  (drop the `dialect_module` filter if Q3 = one set); `src/test/migrationReplay.test.ts`.
  Check: migration replay passes; `useLessons` test returns one lesson for all three dialects.
- [x] **4. Seed compiler.** `model: claude`. Files: new `scripts/curriculum/buildSeed.ts` (port the
  behaviour of Hikaya's `scripts/build-curriculum-seed.ts`, not the file), generated seed migration,
  test. Check: re-running on an unchanged syllabus produces an identical migration; upsert on
  `source_key` keeps `lesson_progress`.
- [ ] **5. Stage 1 content.** *Written; native read owed.* `model: claude`, needs native read. Files: `curriculum/syllabus.json`
  units 1–10 filled, seed regenerated. Check: step 1 test passes; native reader signs off per dialect.
- [ ] **6. Feed keyed on English.** `model: claude`. Files: `supabase/functions/discover-feed/index.ts`
  (+ Deno test). Known words and video vocab compared on the English lemma, not `word_arabic`.
  Check: Deno test where "big" and "large" (both كبير) count as two known words. Stop: video vocab rows
  carry no English lemma; needs a backfill plan first.
- [x] **7. Open the door.** `model: flash`. Files: `src/pages/Library.tsx`, `src/pages/Curriculum.tsx`,
  `src/test/routeReachability.test.ts`, e2e spec. Path tile links to `/curriculum`; learner redirect
  removed when ≥1 stage is published. Check: e2e that a learner reaches lesson 1 from the tile.
- [ ] **8. Path unlocks (H8).** `model: claude`. Port Hikaya's `pathProgress.ts` behaviour after step 7.
  Check: unit tests on the unlock thresholds.
- [ ] **9. Stages 2–3.** *Written; native read owed.* `model: pro` drafts via `curriculum-chat`, `model: claude` reviews; native
  read. Check: as step 5.
