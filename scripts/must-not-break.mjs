#!/usr/bin/env node
/**
 * Must-not-break ledger checker and sync tool.
 *
 * Tracks a small set of critical invariants in must-not-break.json and hashes
 * each rule's covered files (LF-normalised) so changes to covered code flag the
 * rule as stale until its rule and tests are re-read and re-synced.
 *
 *   node scripts/must-not-break.mjs --check [--root <dir>]
 *   node scripts/must-not-break.mjs --sync <id> --note "<what you read>" [--root <dir>]
 *   node scripts/must-not-break.mjs --sync --all --note "<what you read>" [--root <dir>]
 *   node scripts/must-not-break.mjs --list [--root <dir>]
 */
import { createHash } from "node:crypto";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { isAbsolute, relative, resolve, sep, win32 } from "node:path";

const LEDGER_FILE = "must-not-break.json";

class UsageError extends Error {}

function parseArgs(argv) {
  const opts = {
    mode: null,
    root: process.cwd(),
    id: null,
    all: false,
    note: null,
    hasNoteFlag: false,
  };

  const setMode = (mode) => {
    if (opts.mode && opts.mode !== mode) {
      throw new UsageError(`Cannot combine --${opts.mode} and --${mode}`);
    }
    opts.mode = mode;
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--check") {
      setMode("check");
    } else if (arg === "--list") {
      setMode("list");
    } else if (arg === "--sync") {
      setMode("sync");
    } else if (arg === "--all") {
      opts.all = true;
    } else if (arg === "--root") {
      if (i + 1 >= argv.length) throw new UsageError("--root requires a directory path");
      opts.root = resolve(argv[++i]);
    } else if (arg.startsWith("--root=")) {
      const value = arg.slice("--root=".length);
      if (!value) throw new UsageError("--root requires a directory path");
      opts.root = resolve(value);
    } else if (arg === "--note") {
      opts.hasNoteFlag = true;
      if (i + 1 >= argv.length) {
        opts.note = "";
      } else {
        opts.note = argv[++i];
      }
    } else if (arg.startsWith("--note=")) {
      opts.hasNoteFlag = true;
      opts.note = arg.slice("--note=".length);
    } else if (arg === "--help" || arg === "-h") {
      setMode("help");
    } else if (arg.startsWith("-")) {
      throw new UsageError(`Unknown option: ${arg}`);
    } else {
      if (opts.id !== null) throw new UsageError(`Unexpected argument: ${arg}`);
      opts.id = arg;
    }
  }

  if (!opts.mode) {
    throw new UsageError("Specify one of --check, --sync, or --list");
  }
  if (opts.mode !== "sync" && (opts.id !== null || opts.all || opts.hasNoteFlag)) {
    throw new UsageError("--all, --note, and <id> are only valid with --sync");
  }

  return opts;
}

function resolveContainedPath(root, relPath) {
  if (typeof relPath !== "string" || relPath.trim().length === 0) {
    return { ok: false, reason: "must be a non-empty relative path" };
  }
  if (isAbsolute(relPath) || win32.isAbsolute(relPath)) {
    return { ok: false, reason: "must be a relative path, not absolute" };
  }
  const absPath = resolve(root, relPath);
  const rel = relative(root, absPath);
  if (rel === "") {
    return { ok: false, reason: "must point to a file inside --root" };
  }
  if (rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
    return { ok: false, reason: "escapes --root" };
  }
  return { ok: true, absPath };
}

function validateLedger(root, ledger) {
  if (!ledger || typeof ledger !== "object" || !Array.isArray(ledger.rules)) {
    console.error(`invalid ${LEDGER_FILE}: expected an object with a "rules" array`);
    process.exit(1);
  }
  if (ledger.rules.length === 0) {
    console.error(`invalid ${LEDGER_FILE}: "rules" must be a non-empty array`);
    process.exit(1);
  }

  const resolvedRoot = resolve(root);
  const seenIds = new Set();
  const errors = [];

  for (let i = 0; i < ledger.rules.length; i++) {
    const rule = ledger.rules[i];
    if (!rule || typeof rule !== "object") {
      errors.push(`invalid ${LEDGER_FILE}: rule at index ${i} must be an object`);
      continue;
    }

    const hasId = typeof rule.id === "string" && rule.id.trim().length > 0;
    const ruleLabel = hasId ? `rule "${rule.id}"` : `rule at index ${i}`;

    if (!hasId) {
      errors.push(`invalid ${LEDGER_FILE}: rule at index ${i} must have a non-empty string "id"`);
    } else if (seenIds.has(rule.id)) {
      errors.push(`invalid ${LEDGER_FILE}: duplicate rule id "${rule.id}"`);
    } else {
      seenIds.add(rule.id);
    }

    if (typeof rule.rule !== "string" || rule.rule.trim().length === 0) {
      errors.push(`invalid ${LEDGER_FILE}: ${ruleLabel} must have a non-empty string "rule"`);
    }

    if (!Array.isArray(rule.covers)) {
      errors.push(`invalid ${LEDGER_FILE}: ${ruleLabel} must have a "covers" array`);
    } else {
      for (const relPath of rule.covers) {
        const check = resolveContainedPath(resolvedRoot, relPath);
        if (!check.ok) {
          errors.push(
            `invalid ${LEDGER_FILE}: ${ruleLabel} covers path "${String(relPath)}" ${check.reason}`,
          );
        }
      }
    }

    if (!Array.isArray(rule.tests)) {
      errors.push(`invalid ${LEDGER_FILE}: ${ruleLabel} must have a "tests" array`);
    } else {
      for (const relPath of rule.tests) {
        const check = resolveContainedPath(resolvedRoot, relPath);
        if (!check.ok) {
          errors.push(
            `invalid ${LEDGER_FILE}: ${ruleLabel} tests path "${String(relPath)}" ${check.reason}`,
          );
          continue;
        }
        let stat;
        try {
          stat = statSync(check.absPath);
        } catch (err) {
          if (err && (err.code === "ENOENT" || err.code === "ENOTDIR")) {
            errors.push(`invalid ${LEDGER_FILE}: ${ruleLabel} missing test file "${relPath}"`);
            continue;
          }
          throw err;
        }
        if (!stat.isFile()) {
          errors.push(`invalid ${LEDGER_FILE}: ${ruleLabel} test path "${relPath}" is not a file`);
        }
      }
    }
  }

  if (errors.length > 0) {
    for (const message of errors) {
      console.error(message);
    }
    process.exit(1);
  }
}

function loadLedger(root) {
  const ledgerPath = resolve(root, LEDGER_FILE);
  let raw;
  try {
    raw = readFileSync(ledgerPath, "utf8");
  } catch (err) {
    if (err && err.code === "ENOENT") {
      console.error(`missing: ${LEDGER_FILE} not found in ${root}`);
      process.exit(1);
    }
    throw err;
  }

  let ledger;
  try {
    ledger = JSON.parse(raw);
  } catch (err) {
    console.error(`invalid JSON in ${LEDGER_FILE}: ${err.message}`);
    process.exit(1);
  }

  validateLedger(root, ledger);

  return { ledgerPath, ledger };
}

function hashCovers(root, covers) {
  if (!Array.isArray(covers) || covers.length === 0) {
    return { ok: false, missing: ["(no covered files listed)"] };
  }
  const hasher = createHash("sha256");
  const missing = [];
  for (const relPath of covers) {
    const absPath = resolve(root, relPath);
    let content;
    try {
      content = readFileSync(absPath, "utf8");
    } catch (err) {
      if (err && (err.code === "ENOENT" || err.code === "EISDIR")) {
        missing.push(relPath);
        continue;
      }
      throw err;
    }
    const normalized = content.replace(/\r\n/g, "\n");
    hasher.update(`\0${relPath}\0`);
    hasher.update(normalized, "utf8");
  }
  if (missing.length > 0) {
    return { ok: false, missing };
  }
  return { ok: true, hash: hasher.digest("hex") };
}

function todayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

function runCheck(root) {
  const { ledger } = loadLedger(root);
  let failures = 0;

  for (const rule of ledger.rules) {
    const result = hashCovers(root, rule.covers);
    if (!result.ok) {
      console.error(`missing: ${rule.id} (${result.missing.join(", ")})`);
      failures++;
      continue;
    }
    if (!rule.hash || rule.hash !== result.hash) {
      const files = rule.covers.join(", ");
      console.error(
        `stale: ${rule.id} (${files}) -- re-read the rule and its tests, then: npm run sync:mnb -- ${rule.id} --note "<what you read>"`,
      );
      failures++;
    }
  }

  if (failures > 0) {
    process.exit(1);
  }

  console.log(`must-not-break: ${ledger.rules.length} rules hold`);
}

function runSync(root, opts) {
  const note = typeof opts.note === "string" ? opts.note.trim() : "";
  if (!opts.hasNoteFlag || note.length === 0) {
    console.error('sync refused: --note "<what you read>" is required and must not be empty');
    process.exit(1);
  }
  if (opts.all && opts.id !== null) {
    console.error("sync refused: pass either <id> or --all, not both");
    process.exit(1);
  }
  if (!opts.all && opts.id === null) {
    console.error("sync refused: pass a rule <id> or --all");
    process.exit(1);
  }

  const { ledgerPath, ledger } = loadLedger(root);

  let targets;
  if (opts.all) {
    if (ledger.rules.some((r) => typeof r.hash === "string" && r.hash.length > 0)) {
      console.error("sync refused: --all is for the first fill only; sync each rule by <id>");
      process.exit(1);
    }
    targets = ledger.rules;
  } else {
    const match = ledger.rules.find((r) => r.id === opts.id);
    if (!match) {
      console.error(`sync refused: unknown rule "${opts.id}"`);
      process.exit(1);
    }
    targets = [match];
  }

  const today = todayIsoDate();
  const updates = [];
  for (const rule of targets) {
    const result = hashCovers(root, rule.covers);
    if (!result.ok) {
      console.error(`missing: ${rule.id} (${result.missing.join(", ")})`);
      process.exit(1);
    }
    updates.push({ rule, hash: result.hash });
  }

  for (const { rule, hash } of updates) {
    rule.hash = hash;
    rule.synced = today;
    rule.note = note;
  }

  writeFileSync(ledgerPath, JSON.stringify(ledger, null, 2) + "\n", "utf8");
  console.log(`synced ${updates.length} rule(s): ${updates.map((u) => u.rule.id).join(", ")}`);
}

function runList(root) {
  const { ledger } = loadLedger(root);
  const idWidth = Math.max(0, ...ledger.rules.map((r) => String(r.id ?? "").length));
  for (const rule of ledger.rules) {
    const id = String(rule.id ?? "").padEnd(idWidth);
    const synced = (rule.synced || "unsynced").padEnd(10);
    console.log(`${id}  ${synced}  ${rule.rule}`);
  }
}

function printUsage() {
  console.log(
    [
      "Usage:",
      "  node scripts/must-not-break.mjs --check [--root <dir>]",
      '  node scripts/must-not-break.mjs --sync <id> --note "<what you read>" [--root <dir>]',
      '  node scripts/must-not-break.mjs --sync --all --note "<what you read>" [--root <dir>]',
      "  node scripts/must-not-break.mjs --list [--root <dir>]",
    ].join("\n"),
  );
}

try {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.mode === "help") {
    printUsage();
  } else if (opts.mode === "check") {
    runCheck(opts.root);
  } else if (opts.mode === "sync") {
    runSync(opts.root, opts);
  } else if (opts.mode === "list") {
    runList(opts.root);
  }
} catch (err) {
  if (err instanceof UsageError) {
    console.error(err.message);
    process.exit(2);
  }
  throw err;
}
