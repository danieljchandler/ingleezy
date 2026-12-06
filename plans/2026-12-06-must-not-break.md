# Must not break: named rules, a stale check, mutation proof, phone screens

Written 2026-12-06 (Claude Code, Opus). Same plan in arabic-buddy, adapted file lists.
Source: three ideas taken from DeadInternetStudios/100x-engineer-skill (MIT, v0.1.6, read
2026-12-06, not installed): name the few rules that must not break, prove each check can fail,
and flag a rule whose code changed. Nothing from that repo is copied; we write our own.

## Why

CI is strong already (typecheck, lint ratchet, coverage thresholds, edge tests, migration
replay, sharded e2e). Three gaps:

1. Coverage says a line ran, not that a wrong line would be caught. Nothing proves the tests
   on the critical rules can fail.
2. No list says which rules matter and which files carry them, so nothing notices when that
   code changes and its test is not revisited.
3. e2e runs on `Desktop Chrome` only. Learners are on phones; RTL text overflows at 320px.

## The ledger format (fixed here so steps 1 and 2 can run in parallel)

`must-not-break.json` at the repo root:

```json
{
  "version": 1,
  "rules": [
    {
      "id": "fsrs-next-due",
      "rule": "One plain sentence that can be false, in the code's own names.",
      "covers": ["src/lib/fsrsFit.ts"],
      "tests": ["src/test/fsrsFit.test.ts"],
      "hash": "sha256 of the covered files' contents, LF-normalised, joined in listed order",
      "synced": "2026-12-06",
      "note": "what was read at the last sync"
    }
  ]
}
```

## Steps

### [x] 1. Name the rules  `model: claude (Sonnet)`

- Touch: `must-not-break.json` (rules, `hash` left `""`), `AGENTS.md` (new section
  `## Must not break`, after `## Checks`: what the ledger is, the two commands from steps 2
  and 3, and "a PR that changes a covered file re-reads the rule and its tests, then syncs").
- Do not touch: any `src/` or `supabase/` code, any test.
- Candidates (read each, keep 4 to 6, drop or merge freely, add one if a read finds it):
  FSRS scheduling (`src/lib/spacedRepetition.ts`, `src/lib/fsrsFit.ts`), the quiz ladder
  (`src/lib/quizLadder.ts`: a choice answer never earns Easy, production held back), streaks
  (`src/lib/streak.ts`), paid feature access (`src/lib/featureAccess.ts`), the interface
  language fallback if a read shows it is logic and not a lookup (`src/lib/i18n/`). The MSA
  leak detector is shared code from Hikaya; keep it only if ingleezy content depends on it.
- Each rule: one falsifiable sentence (not "XP works": "XP for one completed quiz is awarded
  at most once per quiz id"), `covers` = only the files holding that logic, `tests` = the
  existing test files that check it (find them with grep; a rule with no test gets
  `"tests": []` and a line in the PR body, not a new test here).
- Check: `node -e "JSON.parse(require('fs').readFileSync('must-not-break.json','utf8'))"` exits
  0, and every path in `covers` and `tests` exists (`node -e` one-liner, printed).
- Done when: 4 to 6 rules, every path exists.

### [x] 2. Stale check  `model: antigravity`

- Touch: `scripts/must-not-break.mjs`, `src/test/mustNotBreak.test.ts`, `package.json`
  (script `"check:mnb": "node scripts/must-not-break.mjs --check"`), `.github/workflows/ci.yml`
  (one step `npm run check:mnb` right after typecheck, same job; Actions runs here).
- Do not touch: `must-not-break.json` rules other than `hash`/`synced`/`note`; anything else.
- Behaviour, Node 22, no dependencies:
  - `--check`: for each rule, hash `covers` (sha256 over each file's contents with CRLF→LF,
    in listed order, separated by `\0` + path). Missing file → fail naming it. Hash differs or
    empty → fail: `stale: <id> (<changed files>) -- re-read the rule and its tests, then: npm
    run sync:mnb -- <id> --note "<what you read>"`. Exit 1 on any failure, 0 with
    `must-not-break: N rules hold` otherwise.
  - `--sync <id> --note "<text>"`: refuses an empty note; writes the new hash, today's date,
    the note. `--sync --all --note` for the first fill only. Add `"sync:mnb"` script.
  - `--list`: id, rule, synced date, one line each.
- The test runs the script on a temp dir fixture: holds → 0; edit a covered file → 1 and
  names it; CRLF-only change → still 0; sync without note → refused.
- Check: `npx vitest run src/test/mustNotBreak.test.ts` passes; after step 1 lands,
  `npm run sync:mnb -- --all --note "initial"` then `npm run check:mnb` prints
  `must-not-break: N rules hold`.
- Done when: both print as above and `npm run typecheck` and `npm run lint:ratchet` pass.

### [ ] 3. Mutation proof  `model: antigravity (config) then claude (Sonnet) for the run`

Builds on steps 1 and 2 (stacked branch).

- Touch: `package.json` (devDeps `@stryker-mutator/core`, `@stryker-mutator/vitest-runner`;
  script `"test:mutate"`), `stryker.config.mjs`, `.github/workflows/mutation.yml`, `.gitignore` (`reports/mutation/`, `.stryker-tmp/`). New devDependencies are a vetted add:
  both are the Stryker project's own packages; pin exact versions.
- Config: `mutate` is read at run time from the union of `covers` in `must-not-break.json`
  (TS/JS files only); test runner vitest with `related` tests; `thresholds.break` unset on the
  first run (step 4 sets it); reports `clear-text` + `html`.
- Workflow: weekly (Sunday) + `workflow_dispatch` + on PRs whose diff touches a covered file
  (the job reads the ledger and skips otherwise). Not on every PR: a run is minutes.
- Check: `npm run test:mutate` completes locally and prints a score per file.
- Done when: the score table is pasted into the PR body.

### [ ] 4. Read the survivors  `model: claude (Sonnet)`

- Touch: test files listed in the ledger, new test files beside them, `stryker.config.mjs`
  (`thresholds.break`), `must-not-break.json` (`tests` lists).
- Do not touch: product code. A survivor that shows a real bug is written up in the PR body
  with the steps and the harm, and fixed in a separate risk-tier PR that Daniel merges.
- For each surviving mutant: decide (a) a test is missing → add the smallest test that kills
  it; (b) equivalent mutant (no behaviour change) → list it in the PR body with why; (c) real
  bug → as above. Never weaken a rule to get green.
- Set `thresholds.break` to the reached score minus 5, floored to an integer.
- Check: `npm run test:mutate` score before and after, `npm run test:coverage` passes.
- Done when: every survivor has (a), (b) or (c) in the PR body.

### [ ] 5. Phone screens  `model: antigravity`

Independent of 1 to 4 (own branch).

- Touch: `playwright.config.ts` (projects `phone-320` 320x568, `phone-375` 375x667,
  `phone-430` 430x932, `isMobile` + `hasTouch`, `grep: /@phone/`), `e2e/support/phoneChecks.ts`
  (new), and 4 to 6 existing specs: tag the core learner flows `@phone` (home, today, review,
  a lesson or clip, the tutor call screen, auth) and call the helper at each settled state.
- Do not touch: app code. A real overflow found is listed in the PR body with the screenshot
  path, not fixed here.
- Helper `expectPhoneSafe(page)`: no horizontal scroll (`documentElement.scrollWidth <=
  clientWidth + 1`), no visible text element whose right or left edge leaves the viewport,
  every visible enabled button, link, input or `[role=button]` at least 44x44 CSS px *or*
  inside an element with the `touch-target` class; failures list selector, text and size.
- Desktop projects must not pick up `@phone` tests twice; existing tests stay desktop-only.
- Check: `npx playwright test --project=phone-375` runs the tagged specs; record pass/fail
  counts per project; `npm run typecheck` passes.
- Done when: counts in the PR body; any failure is either a real finding (listed) or a helper
  bug (fixed).

### [ ] 6. Review and merge

- PR A (steps 1+2), PR B (step 5), PR C (steps 3+4, stacked on A).
- Tier: tests, CI and docs only, so **low**, except any product fix from step 4 (risk).
- Review by the other family: what Antigravity wrote gets Claude `/code-review` (medium); what
  Sonnet wrote gets `agy -p` (brief as argument, no tools). Findings answered in the PR body.
- Daniel merges.

## Stops

- A check fails twice → stop that step, escalate per AGENTS.md (argon root-cause, then Claude).
- Stryker cannot run with the repo's vitest setup after two tries → park step 3/4, say why.
- Anything wants to change product code → stop and list it.
