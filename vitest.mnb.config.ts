// Vitest config for mutation testing only (stryker.config.mjs points here).
// It runs just the vitest tests that must-not-break.json names, so a Stryker
// score answers "do the ledger's own tests catch a broken rule?" and the
// initial run does not have to sit through the whole suite (it timed out on
// arabic-buddy's ~700 files). Everything else comes from vitest.config.ts.
import { readFileSync } from "node:fs";
import { defineConfig } from "vitest/config";
import base from "./vitest.config";

type Rule = { tests?: string[] };
const ledger = JSON.parse(readFileSync(new URL("./must-not-break.json", import.meta.url), "utf8")) as {
  rules: Rule[];
};
const tests = [
  ...new Set(ledger.rules.flatMap((r) => r.tests ?? []).filter((t) => /\.test\.tsx?$/.test(t))),
];

// Spread, not mergeConfig: mergeConfig appends arrays, which would keep the
// whole suite in `include`.
export default defineConfig({
  ...base,
  test: { ...base.test, include: tests, coverage: { ...base.test?.coverage, enabled: false } },
});
