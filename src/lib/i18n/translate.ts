/**
 * Arabic → English lookup for the interface chrome.
 *
 * The app's chrome is written in Arabic, inline, across ~190 files. Rather
 * than rewrite every one of them onto keys, the English interface works from
 * a dictionary keyed by the Arabic text itself (`en.json`): the same string a
 * component renders is the key that finds its English. `domTranslator.ts`
 * applies it to what React has rendered.
 *
 * Keys are whitespace-normalised. A key with `{0}`, `{1}`… placeholders is a
 * template literal from the source (`أنجزت ${done} من ${total}`): it matches
 * any text of that shape, and the captured values are carried into the
 * English (translated themselves when they are Arabic chrome too). A `null`
 * value marks Arabic that is deliberately left alone: example words in the
 * sounds lessons, dialect samples in admin tools, AI prompt fragments.
 *
 * `src/test/interfaceDictionary.test.ts` fails when a new Arabic string lands
 * in `src/` without an entry here, so the English interface can't silently
 * fall behind.
 *
 * Plurals: in an English value, `{0#day|days}` reads "1 day" or "5 days"
 * depending on the number captured for {0} (Arabic-Indic digits count too).
 * Use it wherever a count sits in front of a noun.
 */

export type Dictionary = Record<string, string | null>;

const ARABIC = /[؀-ۿ]/;

export function hasArabic(text: string): boolean {
  return ARABIC.test(text);
}

export function normalizeKey(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

interface Template {
  re: RegExp;
  en: string;
  /** Literal characters in the key; more specific templates are tried first. */
  weight: number;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function compileTemplates(dict: Dictionary): Template[] {
  const out: Template[] = [];
  for (const [ar, en] of Object.entries(dict)) {
    if (en === null || !/\{\d+\}/.test(ar)) continue;
    const parts = ar.split(/\{(\d+)\}/);
    let src = "^";
    const order: number[] = [];
    for (let i = 0; i < parts.length; i++) {
      if (i % 2 === 0) src += escapeRegExp(parts[i]);
      else {
        order.push(Number(parts[i]));
        src += "(.+?)";
      }
    }
    src += "$";
    // Re-map captures into placeholder order (a key could list {1} before {0}).
    const mapped = en.replace(/\{(\d+)(#[^}]*)?\}/g, (_, n, plural = "") => `{${order.indexOf(Number(n))}${plural}}`);
    out.push({ re: new RegExp(src, "s"), en: mapped, weight: ar.replace(/\{\d+\}/g, "").length });
  }
  return out.sort((a, b) => b.weight - a.weight);
}

const DIGITS = "٠١٢٣٤٥٦٧٨٩";

/** "1 day" / "5 days": the count as written, then the noun form that fits it. */
export function pluralize(count: string, one: string, other: string): string {
  const n = Number(count.trim().replace(/[٠-٩]/g, (d) => String(DIGITS.indexOf(d))).replace(/,/g, ""));
  return `${count} ${n === 1 ? one : other}`;
}

/** Separators the chrome builds compound labels with: "Title — Ingleezy", "Level · B1". */
const SEPARATORS = [" — ", " · ", " • ", ": ", "، ", " | "];

export interface Translator {
  /** English for one piece of Arabic chrome, or null when there is none. */
  translate(text: string): string | null;
}

export function createTranslator(dict: Dictionary): Translator {
  const templates = compileTemplates(dict);

  const lookup = (key: string, depth: number): string | null => {
    if (!key || !hasArabic(key)) return null;
    if (key in dict) return dict[key];

    for (const t of templates) {
      const m = t.re.exec(key);
      if (!m) continue;
      return t.en.replace(/\{(\d+)(?:#([^|}]*)\|([^}]*))?\}/g, (_, n, one, other) => {
        const value = m[Number(n) + 1] ?? "";
        if (one !== undefined) return pluralize(value, one, other);
        return (depth < 3 && lookup(normalizeKey(value), depth + 1)) || value;
      });
    }

    // "5 أيام", "12 كلمة": a count in front of a dictionary word.
    const count = /^([\d٠-٩.,%+~×]+)\s+(.+)$/.exec(key);
    if (count) {
      const rest = lookup(count[2], depth + 1);
      if (rest) return `${count[1]} ${rest}`;
    }

    if (depth < 3) {
      for (const sep of SEPARATORS) {
        if (!key.includes(sep)) continue;
        const pieces = key.split(sep);
        const translated = pieces.map((p) => (hasArabic(p) ? lookup(normalizeKey(p), depth + 1) : p));
        if (translated.every((p) => p !== null)) return translated.join(sep === "، " ? ", " : sep);
      }
    }
    return null;
  };

  return {
    translate(text: string) {
      if (!hasArabic(text)) return null;
      const key = normalizeKey(text);
      const en = lookup(key, 0);
      if (en === null) return null;
      // Keep the whitespace React put around the run, so "تابع " + {name} reads "Continue Ali".
      const lead = /^\s*/.exec(text)![0];
      const trail = /\s*$/.exec(text)![0];
      return lead + en + trail;
    },
  };
}
