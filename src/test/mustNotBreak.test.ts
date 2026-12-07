import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const REPO_ROOT = resolve(__dirname, "../..");
const SCRIPT = resolve(REPO_ROOT, "scripts/must-not-break.mjs");

interface LedgerRule {
  id: string;
  rule: string;
  covers: string[];
  tests: string[];
  hash: string;
  synced: string;
  note: string;
}

interface Ledger {
  version: number;
  rules: LedgerRule[];
}

const tempDirs: string[] = [];

function createFixture(files: Record<string, string>, ledger: Ledger): string {
  const dir = mkdtempSync(resolve(tmpdir(), "mnb-test-"));
  tempDirs.push(dir);
  for (const [relPath, content] of Object.entries(files)) {
    const abs = resolve(dir, relPath);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content, "utf8");
  }
  writeFileSync(resolve(dir, "must-not-break.json"), JSON.stringify(ledger, null, 2) + "\n", "utf8");
  return dir;
}

function runScript(root: string, args: string[]) {
  return spawnSync(process.execPath, [SCRIPT, "--root", root, ...args], {
    encoding: "utf8",
  });
}

function readLedger(root: string): Ledger {
  return JSON.parse(readFileSync(resolve(root, "must-not-break.json"), "utf8")) as Ledger;
}

function defaultFixture(): string {
  return createFixture(
    {
      "src/lib/alpha.ts": "export const alpha = 1;\nexport const beta = 2;\n",
      "src/lib/gamma.ts": "export const gamma = 3;\n",
      "src/test/alpha.test.ts": "// alpha test\n",
      "src/test/gamma.test.ts": "// gamma test\n",
    },
    {
      version: 1,
      rules: [
        {
          id: "alpha-rule",
          rule: "alpha stays 1 and beta stays 2.",
          covers: ["src/lib/alpha.ts"],
          tests: ["src/test/alpha.test.ts"],
          hash: "",
          synced: "",
          note: "",
        },
        {
          id: "gamma-rule",
          rule: "gamma stays 3.",
          covers: ["src/lib/gamma.ts"],
          tests: ["src/test/gamma.test.ts"],
          hash: "",
          synced: "",
          note: "",
        },
      ],
    },
  );
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe("scripts/must-not-break.mjs", () => {
  it("exits 0 and reports rule count when all covered files match their synced hashes", () => {
    const dir = defaultFixture();

    // Unsynced hashes fail check before the first fill.
    const before = runScript(dir, ["--check"]);
    expect(before.status).toBe(1);
    expect(before.stderr).toContain("stale: alpha-rule (src/lib/alpha.ts)");
    expect(before.stderr).toContain("stale: gamma-rule (src/lib/gamma.ts)");

    const sync = runScript(dir, ["--sync", "--all", "--note", "initial"]);
    expect(sync.status).toBe(0);

    const check = runScript(dir, ["--check"]);
    expect(check.status).toBe(0);
    expect(check.stdout.trim()).toBe("must-not-break: 2 rules hold");

    const ledger = readLedger(dir);
    expect(ledger.rules[0].hash).toMatch(/^[a-f0-9]{64}$/);
    expect(ledger.rules[0].synced).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(ledger.rules[0].note).toBe("initial");
  });

  it("exits 1 and names the rule and covered file when a covered file is edited", () => {
    const dir = defaultFixture();
    expect(runScript(dir, ["--sync", "--all", "--note", "initial"]).status).toBe(0);

    writeFileSync(
      resolve(dir, "src/lib/alpha.ts"),
      "export const alpha = 99;\nexport const beta = 2;\n",
      "utf8",
    );

    const check = runScript(dir, ["--check"]);
    expect(check.status).toBe(1);
    expect(check.stderr).toContain("stale: alpha-rule (src/lib/alpha.ts)");
    expect(check.stderr).toContain('npm run sync:mnb -- alpha-rule --note "<what you read>"');
    expect(check.stderr).not.toContain("gamma-rule");

    const resync = runScript(dir, ["--sync", "alpha-rule", "--note", "re-read alpha rule and tests"]);
    expect(resync.status).toBe(0);
    expect(runScript(dir, ["--check"]).status).toBe(0);

    const ledger = readLedger(dir);
    expect(ledger.rules[0].note).toBe("re-read alpha rule and tests");
    expect(ledger.rules[1].note).toBe("initial");
  });

  it("still exits 0 after a CRLF-only line-ending change", () => {
    const dir = defaultFixture();
    expect(runScript(dir, ["--sync", "--all", "--note", "initial"]).status).toBe(0);

    writeFileSync(
      resolve(dir, "src/lib/alpha.ts"),
      "export const alpha = 1;\r\nexport const beta = 2;\r\n",
      "utf8",
    );

    const check = runScript(dir, ["--check"]);
    expect(check.status).toBe(0);
    expect(check.stdout.trim()).toBe("must-not-break: 2 rules hold");
  });

  it("refuses --sync when --note is missing or empty", () => {
    const dir = defaultFixture();
    const rawBefore = readFileSync(resolve(dir, "must-not-break.json"), "utf8");

    const missingNote = runScript(dir, ["--sync", "alpha-rule"]);
    expect(missingNote.status).toBe(1);
    expect(missingNote.stderr).toContain("--note");

    const emptyNote = runScript(dir, ["--sync", "alpha-rule", "--note", ""]);
    expect(emptyNote.status).toBe(1);
    expect(emptyNote.stderr).toContain("--note");

    const blankNote = runScript(dir, ["--sync", "alpha-rule", "--note", "   "]);
    expect(blankNote.status).toBe(1);
    expect(blankNote.stderr).toContain("--note");

    expect(readFileSync(resolve(dir, "must-not-break.json"), "utf8")).toBe(rawBefore);
  });

  it("fails naming a missing covered file", () => {
    const dir = defaultFixture();
    expect(runScript(dir, ["--sync", "--all", "--note", "initial"]).status).toBe(0);

    unlinkSync(resolve(dir, "src/lib/gamma.ts"));

    const check = runScript(dir, ["--check"]);
    expect(check.status).toBe(1);
    expect(check.stderr).toContain("gamma-rule");
    expect(check.stderr).toContain("src/lib/gamma.ts");
  });

  it("refuses --sync --all after the first fill", () => {
    const dir = defaultFixture();
    expect(runScript(dir, ["--sync", "--all", "--note", "initial"]).status).toBe(0);

    const secondAll = runScript(dir, ["--sync", "--all", "--note", "rubber stamp"]);
    expect(secondAll.status).toBe(1);
    expect(secondAll.stderr).toContain("first fill");
  });

  it("prints id, synced date, and rule on one line each with --list", () => {
    const dir = defaultFixture();
    expect(runScript(dir, ["--sync", "--all", "--note", "initial"]).status).toBe(0);

    const list = runScript(dir, ["--list"]);
    expect(list.status).toBe(0);
    const lines = list.stdout.trim().split(/\r?\n/);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain("alpha-rule");
    expect(lines[0]).toContain("alpha stays 1 and beta stays 2.");
    expect(lines[0]).toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(lines[1]).toContain("gamma-rule");
    expect(lines[1]).toContain("gamma stays 3.");
  });

  it("rejects an empty rules array", () => {
    const dir = createFixture({}, { version: 1, rules: [] });

    const check = runScript(dir, ["--check"]);
    expect(check.status).toBe(1);
    expect(check.stderr).toContain("rules");
    expect(check.stderr).toContain("non-empty");

    const list = runScript(dir, ["--list"]);
    expect(list.status).toBe(1);
    expect(list.stderr).toContain("non-empty");
  });

  it("rejects a rule with an empty id or rule text", () => {
    const emptyIdDir = createFixture(
      {
        "src/lib/alpha.ts": "export const alpha = 1;\n",
        "src/test/alpha.test.ts": "// alpha test\n",
      },
      {
        version: 1,
        rules: [
          {
            id: "",
            rule: "alpha stays 1.",
            covers: ["src/lib/alpha.ts"],
            tests: ["src/test/alpha.test.ts"],
            hash: "",
            synced: "",
            note: "",
          },
        ],
      },
    );

    const emptyIdCheck = runScript(emptyIdDir, ["--check"]);
    expect(emptyIdCheck.status).toBe(1);
    expect(emptyIdCheck.stderr).toContain('"id"');

    const emptyRuleDir = createFixture(
      {
        "src/lib/alpha.ts": "export const alpha = 1;\n",
        "src/test/alpha.test.ts": "// alpha test\n",
      },
      {
        version: 1,
        rules: [
          {
            id: "alpha-rule",
            rule: "   ",
            covers: ["src/lib/alpha.ts"],
            tests: ["src/test/alpha.test.ts"],
            hash: "",
            synced: "",
            note: "",
          },
        ],
      },
    );

    const emptyRuleCheck = runScript(emptyRuleDir, ["--check"]);
    expect(emptyRuleCheck.status).toBe(1);
    expect(emptyRuleCheck.stderr).toContain("alpha-rule");
    expect(emptyRuleCheck.stderr).toContain('"rule"');
  });

  it("rejects duplicate rule ids and names the duplicate", () => {
    const dir = createFixture(
      {
        "src/lib/alpha.ts": "export const alpha = 1;\n",
        "src/test/alpha.test.ts": "// alpha test\n",
      },
      {
        version: 1,
        rules: [
          {
            id: "dup-rule",
            rule: "first rule.",
            covers: ["src/lib/alpha.ts"],
            tests: ["src/test/alpha.test.ts"],
            hash: "",
            synced: "",
            note: "",
          },
          {
            id: "dup-rule",
            rule: "second rule.",
            covers: ["src/lib/alpha.ts"],
            tests: ["src/test/alpha.test.ts"],
            hash: "",
            synced: "",
            note: "",
          },
        ],
      },
    );

    const check = runScript(dir, ["--check"]);
    expect(check.status).toBe(1);
    expect(check.stderr).toContain("duplicate");
    expect(check.stderr).toContain("dup-rule");
  });

  it("rejects covers paths that escape --root", () => {
    const dir = createFixture(
      {
        "src/test/alpha.test.ts": "// alpha test\n",
      },
      {
        version: 1,
        rules: [
          {
            id: "escape-rule",
            rule: "covers must stay inside root.",
            covers: ["../x"],
            tests: ["src/test/alpha.test.ts"],
            hash: "",
            synced: "",
            note: "",
          },
        ],
      },
    );

    const check = runScript(dir, ["--check"]);
    expect(check.status).toBe(1);
    expect(check.stderr).toContain("escape-rule");
    expect(check.stderr).toContain("../x");
    expect(check.stderr).toContain("--root");
  });

  it("rejects absolute paths in covers", () => {
    const absPath = resolve(tmpdir(), "mnb-absolute-cover.ts");
    const dir = createFixture(
      {
        "src/test/alpha.test.ts": "// alpha test\n",
      },
      {
        version: 1,
        rules: [
          {
            id: "abs-rule",
            rule: "covers must be relative.",
            covers: [absPath],
            tests: ["src/test/alpha.test.ts"],
            hash: "",
            synced: "",
            note: "",
          },
        ],
      },
    );

    const check = runScript(dir, ["--check"]);
    expect(check.status).toBe(1);
    expect(check.stderr).toContain("abs-rule");
    expect(check.stderr).toContain(absPath);
    expect(check.stderr).toContain("relative");
  });

  it("fails naming a missing tests file", () => {
    const dir = defaultFixture();
    expect(runScript(dir, ["--sync", "--all", "--note", "initial"]).status).toBe(0);

    unlinkSync(resolve(dir, "src/test/gamma.test.ts"));

    const check = runScript(dir, ["--check"]);
    expect(check.status).toBe(1);
    expect(check.stderr).toContain("gamma-rule");
    expect(check.stderr).toContain("src/test/gamma.test.ts");
    expect(check.stderr).toContain("missing test file");
  });
});
