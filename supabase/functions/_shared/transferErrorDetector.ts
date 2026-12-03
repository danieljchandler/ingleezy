// Arabic→English transfer-error detector — the English-target mirror of
// msaLeakDetector.ts, with the same philosophy and the same limits.
//
// It is a lexical matcher: it catches known Arabic-shaped phrases (calques
// like "open the light", preposition transfer like "married from", spelling
// swaps like "broblem") that are wrong in essentially any context. It is
// deliberately blind to grammar-shaped errors — a missing copula or article
// depends on sentence structure, and string matching there would flag
// innocent text ("he go" inside "where did he go"). Those are graded by the
// AI passes; this detector is the cheap deterministic first line, used to
// tag learner output for the learner_errors flywheel and to sanity-check
// generated example sentences that are *supposed* to be correct English.
//
// Import-free (mirrors msaLeakDetector) so the Vitest suite tests it directly.

import {
  FALLBACK_INTERFERENCE_RULES,
  harvestTransferPatterns,
  type TransferPattern,
} from './englishPromptCore.ts';

export interface TransferError {
  /** The matched Arabic-shaped phrase, as found in the text. */
  match: string;
  category: string;
  /** Character offset of the match in the input text. */
  index: number;
  rule_id?: string;
  /** The natural-English form, when the rulebook pairs one. */
  suggestion?: string;
}

export interface TransferScanResult {
  errors: TransferError[];
  severity: 'none' | 'low' | 'medium' | 'high';
}

/** Built-in patterns, harvested from the fallback rulebook at module load. */
export const BUILTIN_TRANSFER_PATTERNS: TransferPattern[] =
  harvestTransferPatterns(FALLBACK_INTERFERENCE_RULES);

function severityFor(count: number): TransferScanResult['severity'] {
  if (count === 0) return 'none';
  if (count === 1) return 'low';
  if (count <= 3) return 'medium';
  return 'high';
}

const regexCache = new Map<string, RegExp>();

function patternRegex(pattern: string): RegExp {
  let re = regexCache.get(pattern);
  if (!re) {
    const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
    re = new RegExp(`\\b${escaped}\\b`, 'gi');
    regexCache.set(pattern, re);
  }
  return re;
}

const ARABIC_PUNCTUATION_MAP: Record<string, string> = {
  '،': ',',
  '؟': '?',
  '؛': ';',
};

const ARABIC_LETTERS_RE = /[\u0621-\u064A\u066E-\u066F\u0671-\u06D3\u06EE-\u06EF\u06FA-\u06FF]/;
const ARABIC_PUNCTUATION_RE = /[،؟؛]/g;
const LOWERCASE_I_RE =
  /(^|\s|[,"'“‘،؛])(i)(?=(?:'(?:m|ve|ll|d))?(?:\s|[!?,;:"'”’؟،؛]|\.(?![A-Za-z])|$))/g;
const SENTENCE_START_RE = /([.!?]+)(\s+)([a-z][A-Za-z']*)/g;
const ABBREVIATION_END_RE = /(?:^|[\s("'])(?:a\.m|p\.m|e\.g|i\.e|u\.s|etc|mr|mrs|ms|dr)\.$/i;

export interface DetectTransferOptions {
  /**
   * When true, also flag written-English mechanics errors (lowercase `i`,
   * uncapitalized sentence starts, and Arabic punctuation in English text).
   * Off by default so spoken ASR transcripts are not graded on punctuation.
   */
  mechanics?: boolean;
}

function detectMechanicsErrors(text: string): TransferError[] {
  const out: TransferError[] = [];
  const capIndices = new Set<number>();

  if (!ARABIC_LETTERS_RE.test(text)) {
    ARABIC_PUNCTUATION_RE.lastIndex = 0;
    let pm: RegExpExecArray | null;
    while ((pm = ARABIC_PUNCTUATION_RE.exec(text)) !== null) {
      out.push({
        match: pm[0],
        category: 'punctuation',
        index: pm.index,
        suggestion: ARABIC_PUNCTUATION_MAP[pm[0]],
      });
    }
  }

  LOWERCASE_I_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = LOWERCASE_I_RE.exec(text)) !== null) {
    const idx = m.index + m[1].length;
    capIndices.add(idx);
    out.push({
      match: m[2],
      category: 'capitalization',
      index: idx,
      suggestion: 'I',
    });
  }

  SENTENCE_START_RE.lastIndex = 0;
  while ((m = SENTENCE_START_RE.exec(text)) !== null) {
    // Skip ellipses ("wait... what") and common abbreviations ("7 a.m. or 5 p.m.").
    if (m[1].includes('..')) continue;
    if (m[1] === '.') {
      const prefix = text.slice(0, m.index + 1);
      if (ABBREVIATION_END_RE.test(prefix)) continue;
    }
    const idx = m.index + m[1].length + m[2].length;
    if (capIndices.has(idx)) continue;
    const word = m[3];
    capIndices.add(idx);
    out.push({
      match: word,
      category: 'capitalization',
      index: idx,
      suggestion: word[0].toUpperCase() + word.slice(1),
    });
  }

  return out;
}

/**
 * Scan English text for known transfer patterns. `extraPatterns` lets the
 * caller add rulebook-derived patterns from the DB cache (englishHelpers'
 * getTransferPatterns) on top of the built-ins.
 */
export function detectTransferErrors(
  text: string,
  extraPatterns: TransferPattern[] = [],
  options: DetectTransferOptions = {},
): TransferScanResult {
  if (!text || !/[A-Za-z]/.test(text)) return { errors: [], severity: 'none' };

  const patterns = new Map<string, TransferPattern>();
  for (const p of BUILTIN_TRANSFER_PATTERNS) patterns.set(p.pattern, p);
  // DB-derived patterns win over built-ins: they carry rule ids for the
  // flywheel, and the rulebook is where corrections/retirements happen.
  for (const p of extraPatterns) patterns.set(p.pattern, p);

  const errors: TransferError[] = [];
  for (const p of patterns.values()) {
    const re = patternRegex(p.pattern);
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      errors.push({
        match: m[0],
        category: p.category,
        index: m.index,
        rule_id: p.rule_id,
        suggestion: p.suggestion,
      });
    }
  }
  if (options.mechanics === true) {
    errors.push(...detectMechanicsErrors(text));
  }
  errors.sort((a, b) => a.index - b.index);
  return { errors, severity: severityFor(errors.length) };
}
