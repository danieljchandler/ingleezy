import { readFileSync } from "node:fs";

const ledger = JSON.parse(
  readFileSync(new URL("./must-not-break.json", import.meta.url), "utf8"),
);

const MUTABLE_EXT = /\.(?:ts|tsx|js|mjs)$/;
const VITEST_TEST = /\.test\.tsx?$/;
const DENO_TEST = /^supabase\/functions\/_test\/.*_test\.ts$/;

const included = new Set();
const skipped = new Map();

for (const rule of ledger.rules ?? []) {
  const covers = rule.covers ?? [];
  const tests = rule.tests ?? [];
  const hasVitestTest = tests.some((t) => VITEST_TEST.test(t));
  const denoOnly =
    !hasVitestTest &&
    tests.length > 0 &&
    tests.every((t) => DENO_TEST.test(t));

  for (const file of covers) {
    if (!MUTABLE_EXT.test(file)) {
      if (!included.has(file) && !skipped.has(file)) {
        skipped.set(file, "not a .ts/.tsx/.js/.mjs file");
      }
      continue;
    }

    if (hasVitestTest) {
      included.add(file);
      skipped.delete(file);
    } else if (!included.has(file) && !skipped.has(file)) {
      const reason = denoOnly
        ? `Deno-only tests (${tests.join(", ")}); Vitest does not run them`
        : tests.length === 0
          ? `no Vitest test listed in rule "${rule.id}"`
          : `no Vitest test (.test.ts/.test.tsx) listed in rule "${rule.id}" (${tests.join(", ")})`;
      skipped.set(file, reason);
    }
  }
}

for (const [file, reason] of skipped) {
  console.log(`[stryker] skipping ${file}: ${reason}`);
}

const mutate = [...included];

/** @type {import('@stryker-mutator/api/core').PartialStrykerOptions} */
const config = {
  packageManager: "npm",
  testRunner: "vitest",
  vitest: {
    configFile: "vitest.mnb.config.ts",
    related: true,
  },
  mutate,
  coverageAnalysis: "perTest",
  reporters: ["clear-text", "html", "progress"],
  htmlReporter: {
    fileName: "reports/mutation/index.html",
  },
  tempDirName: ".stryker-tmp",
  thresholds: {
    high: 80,
    low: 60,
    break: null,
  },
  concurrency: 4,
  timeoutMS: 60000,
};

export default config;
