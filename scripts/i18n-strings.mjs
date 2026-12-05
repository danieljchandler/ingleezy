#!/usr/bin/env node
/**
 * Lists the Arabic interface strings in src/ and checks each has an English
 * entry in src/lib/i18n/en.json (the English and hybrid interface modes).
 *
 *   node scripts/i18n-strings.mjs            # report missing entries
 *   node scripts/i18n-strings.mjs --add-todo # add missing keys with "TODO" values to fill in
 *
 * Every Arabic string literal, template literal and JSX text run counts.
 * Template literals become keys with {0}, {1}… where the ${…} parts were,
 * and so do JSX elements that mix Arabic text with {expressions}.
 * English values can pluralise a count: `{0#day|days}`.
 * Give a key the value null to leave that Arabic as it is in English mode
 * (example words, dialect samples, prompt text).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "src");
const DICT = path.join(SRC, "lib/i18n/en.json");
const ARABIC = /[؀-ۿ]/;

const skip = (p) =>
  /\.test\.tsx?$/.test(p) ||
  p.includes(`${path.sep}test${path.sep}`) ||
  p.includes(`integrations${path.sep}supabase`) ||
  p.includes(`lib${path.sep}i18n${path.sep}`);

export function collectArabicStrings(srcDir = SRC) {
  const found = new Map();
  const add = (text, file) => {
    const key = text.replace(/\s+/g, " ").trim();
    if (!ARABIC.test(key)) return;
    if (!found.has(key)) found.set(key, path.relative(srcDir, file));
  };
  // `<p>أنجزت {done} من {total}</p>` renders as separate text runs; the
  // English layer translates them as one sentence ("أنجزت {0} من {1}"), so
  // it needs that key as well as the pieces.
  const addSentence = (node, file) => {
    const kids = node.children.filter((c) => !(ts.isJsxText(c) && c.containsOnlyTriviaWhiteSpaces));
    if (kids.length < 2) return;
    const plain = (c) => ts.isJsxText(c) || (ts.isJsxExpression(c) && c.expression && !ts.isJsxElement(c.expression) && !ts.isJsxSelfClosingElement(c.expression));
    if (!kids.every(plain) || !kids.some((c) => ts.isJsxText(c) && ARABIC.test(c.text))) return;
    let i = 0;
    const literal = (c) => ts.isJsxExpression(c) && c.expression && ts.isStringLiteralLike(c.expression);
    add(kids.map((c) => (ts.isJsxText(c) ? c.text : literal(c) ? c.expression.text : `{${i++}}`)).join(""), file);
  };
  const scan = (file) => {
    const source = fs.readFileSync(file, "utf8");
    if (!ARABIC.test(source)) return;
    const kind = file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
    const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, kind);
    const visit = (node) => {
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) add(node.text, file);
      else if (ts.isJsxText(node)) add(node.text, file);
      else if (ts.isJsxElement(node)) addSentence(node, file);
      else if (ts.isTemplateExpression(node)) {
        let text = node.head.text;
        node.templateSpans.forEach((span, i) => (text += `{${i}}${span.literal.text}`));
        add(text, file);
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  };
  const walk = (dir) => {
    for (const name of fs.readdirSync(dir)) {
      const p = path.join(dir, name);
      if (fs.statSync(p).isDirectory()) walk(p);
      else if (/\.tsx?$/.test(name) && !skip(p)) scan(p);
    }
  };
  walk(srcDir);
  return found;
}

export function missingEntries(dict = JSON.parse(fs.readFileSync(DICT, "utf8"))) {
  return [...collectArabicStrings()].filter(([key]) => !(key in dict));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dict = JSON.parse(fs.readFileSync(DICT, "utf8"));
  const missing = missingEntries(dict);
  for (const [key, file] of missing) console.log(`${file}\t${key}`);
  if (process.argv.includes("--add-todo") && missing.length) {
    for (const [key] of missing) dict[key] = "TODO";
    const sorted = Object.fromEntries(Object.keys(dict).sort().map((k) => [k, dict[k]]));
    fs.writeFileSync(DICT, JSON.stringify(sorted, null, 1) + "\n");
    console.log(`Added ${missing.length} TODO entries to src/lib/i18n/en.json`);
  }
  console.log(missing.length ? `${missing.length} Arabic strings have no English entry.` : "Every Arabic string has an English entry.");
  process.exitCode = missing.length ? 1 : 0;
}
