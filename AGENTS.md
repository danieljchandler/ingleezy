# Ingleezy — agent brief

**Start here.** Daniel's shared skills and memory live outside this repo. Open the `foundation` skill first:
your skill list, else the command-center connector (`skill`, name `foundation`), else `add_repo`
`danieljchandler/agent-config` and read `.claude/skills/foundation/SKILL.md`. Do this before
saying a skill or memory is missing. Global brief: agent-config `AGENTS.md`.

Read by every coding agent that opens this repo (Claude Code via `CLAUDE.md`'s
`@AGENTS.md`; Codex, Antigravity and Hermes directly). The global brief in
`agent-config/AGENTS.md` still applies. What the app is and how to run it: `README.md`.

## Memory map
- Hub: `projects/ingleezy.md` in the vault (state, decisions, open items; read it first)
- NotebookLM: none
- Chan Plan project: none
- Drive: `C:\ai\projects\english-app` (machines A and B only, not in a cloud session)

## Checks

What CI runs (`.github/workflows/ci.yml`), in order: `npm run typecheck`,
`npm run lint:ratchet`, `npm run test:coverage`, `npm run build`, and `npm run test:edge`
for the edge functions. `npm run check:edge` needs `deno`.

## Must not break

`must-not-break.json` at the repo root is a ledger of the few rules where a wrong line
harms a learner or costs money: one falsifiable sentence each, the files that hold the
logic (`covers`), the tests that check it (`tests`), and a hash of the covered files as
last read. When a covered file changes, the hash goes stale and CI fails.

- `npm run check:mnb` fails on any stale rule (arrives in plan step 2).
- `npm run sync:mnb -- <id> --note "what you read"` records a re-read (step 2).
- `npm run test:mutate` runs mutation testing over the covered files (step 3).

A PR that changes a covered file re-reads the rule and its tests, fixes either if they no
longer agree, then syncs. Syncing is a claim that you read them, not a way to turn CI green.
Plan: `plans/2026-12-06-must-not-break.md`.

## English course

The lessons are the JSON files in `curriculum/english/units/` (how to write one:
`curriculum/english/AUTHORING.md`). After changing one, run
`node scripts/curriculum/build-seed.mjs`: it writes a new seed migration, and
`src/test/curriculum.test.ts` fails until it has. Never rename a lesson `key`, because
progress and review cards hang from it.

## Interface language

The chrome is written in Arabic in the components. English and hybrid modes
(Settings → Interface language) translate it at runtime from
`src/lib/i18n/en.json`, keyed by the Arabic text. Adding or changing an Arabic
string means adding its English there: `node scripts/i18n-strings.mjs` lists
what's missing (`--add-todo` stubs them), and `src/test/interfaceDictionary.test.ts`
fails CI until it's done. Use `null` for Arabic that should stay Arabic, and
`data-no-translate` on an element to keep it out of the English layer.
