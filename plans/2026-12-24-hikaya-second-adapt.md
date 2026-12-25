# Second Hikaya adaptation (2026-12-24)

Daniel asked for Hikaya's functionality, layout, app UI and AI tools wherever they
make sense here, with Ingleezy's branding kept, planned and then built with agents,
and as few check-ins as possible. One branch and one pull request,
`claude/project-thread-bgso3k`. Hikaya (`danieljchandler/arabic-buddy`, main
`23c50579`) is a reference only; nothing is written there.

## What carries over, and how it changes

| Hikaya | Here |
|---|---|
| Dock Home / Learn / Ask / Review / Me, a rail on desktop | المقاطع · تعلّم · اسأل · مراجعة · أنا, rail on the right (left in English mode) |
| The Arabic word drawn big as each page's and tile's picture | The **English** word is the picture; in English mode the Arabic one is (`src/components/caption/`) |
| Oxblood, mustard and ink blocks | Red, light and graphite blocks (`tones.ts`) |
| Four skill tiles, Words & Grammar, a page per skill | `src/lib/surfaces.ts`, `/library`, `/skills/:skillId`; the Talk tab became Speak |
| Today, My Words, Review, Discover, video page redesigns | Same layouts in Caption · Rec |
| Assistant that acts, remembers, role-plays, takes dictation | Same, in simple Arabic chrome with dialect explanations |
| Monologue, Sound Pairs, C-test, mistake drill, chunk coach, mnemonic pictures, camera, worksheets, Word Clips | Rebuilt for English: English minimal pairs, an English C-test, English errors |
| Settings groups, delete account, tutor memory, tool index | Same |

## Decisions made without asking (all reversible)

1. **Add left the dock.** Ask has the middle. Add is a + on the clips feed, a row on Learn and on Me.
2. **One edge function for the small AI tools** (`learner-tools`, chosen by `action`) and one for `delete-account`. Supabase Free allows 100 functions per project; this takes 96 to 98.
3. **The live voice branch (PR 55) is merged into this one**, so the tutor call runs on Gemini and needs no OpenAI key. Its two known limits come with it: a call that drops cannot resume on the same token, and settling a call early only refunds time not yet passed.
4. **Photo to words is admin-only**, as it began in Hikaya: photos go to Google on the free key, whose terms let Google use what it is sent.
5. **Saved moments link back to the clip** at its timestamp; no audio or frames are copied.
6. **Word Clips reads the transcripts already published.** Hikaya's mining and approval pipeline is not needed at this library's size.
7. **The curriculum stays announced as "soon".** It needs a syllabus (`plans/2026-12-05-english-curriculum.md`).

## Not carried over, and why

- Only meaningful for Arabic: alphabet, harakat, MSA bridge, dialect compare, Bible, Arabic lexicon, Munsit and Fanar.
- Heritage art, dances and songs: against this brand.
- Waitlist and Turnstile, ID logins, R2 storage, Worker hosting: this app's sign-up and hosting work as they are.
- `word_assets` pictures for every quiz card: about $0.067 a picture.
- The review-reminder cron and the translation-editor pipeline: need secrets or staff this project does not have.

## Build order

1. **Shared base** (done first, by hand): migrations `202612241000..1002`, dock and rail, building blocks, Learn and skill pages, stub routes, `learner-tools` door.
2. **Round 1**, four agents: Today and My Words · Review · Discover and the video page · Ask AI.
3. **Round 2**, four agents: speaking and listening tools · words tools · Settings, Me, progress, pricing, delete account · practice pages and admin.
4. **Whole-app pass**: every check, screenshots at phone and desktop in both languages, fixes.

## Rules every agent follows

- **Read first:** `AGENTS.md`, `src/components/caption/*`, `src/components/layout/{PageHeader,AppShell}.tsx`, `src/pages/{Library,Skill}.tsx`, `src/components/shell/AppDock.tsx`. Then the Hikaya files named in the brief, in `/home/claude/arabic-buddy` (read only).
- **Keep what works here.** Port layout, interaction and features into Ingleezy's own hooks and data. Do not replace working Ingleezy logic with Hikaya's Arabic-learning logic. The learner studies English; explanations are in their dialect.
- **Chrome is simple Arabic** (light MSA, no colloquial words), right to left, with every new string in `src/lib/i18n/en.json`: `node scripts/i18n-strings.mjs --add-todo`, then replace each `TODO` with natural English. Interpolated text goes in one template literal or one JSX run, never split across elements. English learning content is `dir="ltr"`.
- **Brand:** red (`bg-accent text-accent-foreground`) is a highlighter: at most one or two red blocks on a screen. Everything else graphite and light. Wrong answers are amber (`destructive`), right ones green (`success`). No gradients, washes, tinted green or red cards, or heritage motifs. Never letter-space Arabic.
- **Layout:** `PageHeader` with `section`, `word`, `hint` on every page; `BandTile` for the main choice, `WordRow` for lists; `AppShell wide` where a desktop grid helps. Logical sides (`ms/me/ps/pe/start/end`). Tap targets 44px. Loading, empty and error are three different states: an error offers a retry and never reads as "nothing here".
- **AI calls** go through `learner-tools` or an existing function, never a new function. Caps on every call. Output is validated before use.
- **Tests:** every new lib module, hook and component with logic has a test; e2e specs for changed pages are updated to say what is now true. Never skip or weaken a test to get green.
- **Files outside your list** are someone else's. If you need a change there, make the smallest one and say so in your report.
- Comments say why, briefly.

## Added while building

8. **Deleting an account cancels only subscriptions stamped with that learner's id.** Checkout sells Hikaya's Stripe products from the same Stripe account, so a customer matched by email can hold a Hikaya subscription. One with no stamp stops the deletion.
9. **A new account's public name is empty until the learner sets one.** It used to be the first half of their email, shown on the leaderboard. Names already saved are unchanged.
10. **The leaderboard and friend search work again** (`20261224100300`): since May, row security hid every other learner's points.
11. **Every signed-in chat with the tutor is kept in Past chats**, and the learner can delete it there.

## Still open

- Syllabus questions in `plans/2026-12-05-english-curriculum.md`.
- A native read of the new Arabic, and a teacher's read of the sound pairs and the C-test passages and cut-offs.
- One try of each new AI tool against the real Gemini key: tests use stand-ins.
- The tutor-lesson upload and Transcribe servers still expect Arabic speech.
- XP race challenges between friends never progress: nothing writes their progress columns.
