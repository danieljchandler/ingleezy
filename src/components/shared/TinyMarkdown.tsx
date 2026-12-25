import type { ReactNode } from "react";

/**
 * Tiny markdown renderer for AI replies.
 * Handles: paragraphs, line breaks, **bold**, *italic*, `code`, --- rules, and simple - / * bullet lists.
 * Skipping react-markdown saves ~35 kB gz on this chunk.
 *
 * `renderArabicRun`, when provided, receives each run of Arabic script inside
 * plain text so the host can make it interactive (tappable words); by default
 * Arabic renders as ordinary text. `renderEnglishRun` is the same for runs of
 * English, which is what the tutor's Arabic explanations quote.
 */

export type RenderArabicRun = (text: string, ctx: { block: string }) => ReactNode;

export type RenderEnglishRun = (text: string) => ReactNode;

// A stretch of English with the punctuation inside it, so that "Hi! How are
// you?" in an Arabic line is one run and keeps its order. A full stop or a
// closing quote after it belongs to the Arabic sentence around it.
const ENGLISH_RUN = /[A-Za-z](?:[A-Za-z0-9'’\-\s.,!?;:$£€%&/()"“”]*[A-Za-z0-9%])?[!?]*/g;

/** The runs of English in `text`, each closing the bracket it opened. */
function englishRuns(text: string): { index: number; run: string }[] {
  return [...text.matchAll(ENGLISH_RUN)].map((match) => {
    const run = match[0];
    const open = run.split("(").length > run.split(")").length;
    return { index: match.index, run: open && text[match.index + run.length] === ")" ? `${run})` : run };
  });
}

interface RunRenderers {
  arabic?: RenderArabicRun;
  english?: RenderEnglishRun;
}

/** What one node of a line is, so English split by **bold** can be kept in one piece. */
interface Piece {
  node: ReactNode;
  kind: "english" | "gap" | "other";
}

const plain = (text: string): Piece => ({ node: text, kind: /^[\s.,!?;:'"“”()/&-]*$/.test(text) ? "gap" : "other" });

/** All English, whatever formatting is inside. */
const isEnglish = (pieces: Piece[]) =>
  pieces.some((p) => p.kind === "english") && pieces.every((p) => p.kind !== "other");

/**
 * English on both sides of a bold word is one sentence. Left as separate
 * isolated runs in an Arabic line, its parts would be laid out right to left:
 * "your pen? borrow Can I".
 */
function joinEnglish(pieces: Piece[]): ReactNode[] {
  const nodes: ReactNode[] = [];
  let i = 0;
  while (i < pieces.length) {
    let last = i;
    if (pieces[i].kind === "english") {
      for (let j = i + 1; j < pieces.length && pieces[j].kind !== "other"; j++) {
        if (pieces[j].kind === "english") last = j;
      }
    }
    if (last > i) nodes.push(<bdi key={`en${i}`} dir="ltr">{pieces.slice(i, last + 1).map((p) => p.node)}</bdi>);
    else nodes.push(pieces[i].node);
    i = last + 1;
  }
  return nodes;
}

// A run of Arabic script plus the punctuation/spaces that join it.
const ARABIC_RUN = /[؀-ۿ][؀-ۿ\s،؟ـ]*/g;

function renderText(
  text: string,
  block: string,
  { arabic: renderArabicRun, english: renderEnglishRun }: RunRenderers,
  keyStart: number,
): { pieces: Piece[]; key: number } {
  let key = keyStart;
  if (!renderArabicRun && !renderEnglishRun) return { pieces: [{ node: text, kind: "other" }], key };
  const pieces: Piece[] = [];
  let last = 0;
  const runs = renderEnglishRun
    ? englishRuns(text)
    : [...text.matchAll(ARABIC_RUN)].map((match) => ({ index: match.index, run: match[0] }));
  for (const { index, run } of runs) {
    if (index > last) pieces.push(plain(text.slice(last, index)));
    pieces.push(
      renderEnglishRun
        ? // Isolated, so the Arabic around it cannot reorder it.
          { node: <bdi key={key++}>{renderEnglishRun(run)}</bdi>, kind: "english" }
        : { node: <span key={key++}>{renderArabicRun?.(run, { block })}</span>, kind: "other" },
    );
    last = index + run.length;
  }
  if (last < text.length) pieces.push(plain(text.slice(last)));
  return { pieces, key };
}

export function renderInline(
  text: string,
  renderArabicRun?: RenderArabicRun,
  renderEnglishRun?: RenderEnglishRun,
): ReactNode[] {
  const runs: RunRenderers = { arabic: renderArabicRun, english: renderEnglishRun };
  const pieces: Piece[] = [];
  const regex = /(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  const pushText = (t: string) => {
    const r = renderText(t, text, runs, key);
    key = r.key;
    pieces.push(...r.pieces);
  };
  while ((match = regex.exec(text)) !== null) {
    if (match.index > last) pushText(text.slice(last, match.index));
    const tok = match[0];
    if (tok.startsWith("**")) {
      const r = renderText(tok.slice(2, -2), text, runs, 0);
      pieces.push({
        node: <strong key={key++}>{joinEnglish(r.pieces)}</strong>,
        kind: isEnglish(r.pieces) ? "english" : "other",
      });
    } else if (tok.startsWith("`")) {
      pieces.push({
        node: (
          <code key={key++} className="rounded bg-muted px-1 py-0.5 text-[0.85em]">
            {tok.slice(1, -1)}
          </code>
        ),
        kind: "other",
      });
    } else {
      const r = renderText(tok.slice(1, -1), text, runs, 0);
      pieces.push({ node: <em key={key++}>{joinEnglish(r.pieces)}</em>, kind: isEnglish(r.pieces) ? "english" : "other" });
    }
    last = regex.lastIndex;
  }
  if (last < text.length) pushText(text.slice(last));
  return joinEnglish(pieces);
}

const count = (text: string, letters: RegExp) => text.match(letters)?.length ?? 0;

/**
 * "auto" looks for the first letter outside an isolated run, and every English
 * run is one, so an English reply with a single Arabic word in it would be laid
 * out right to left. An Arabic line that opens on the word it explains stays
 * Arabic.
 */
const directionOf = (text: string): "ltr" | "auto" =>
  /^[^A-Za-z\u0600-\u06FF]*[A-Za-z]/.test(text) && count(text, /[A-Za-z]/g) > count(text, /[\u0621-\u064A]/g) ? "ltr" : "auto";

/** A line of only dashes or stars, which tutors put between sections. */
const isRule = (line: string) => /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line);

export function TinyMarkdown({
  source,
  renderArabicRun,
  renderEnglishRun,
}: {
  source: string;
  renderArabicRun?: RenderArabicRun;
  renderEnglishRun?: RenderEnglishRun;
}) {
  const blocks: ReactNode[] = [];
  // An all-English paragraph in an Arabic reply reads left to right.
  const dirOf = (text: string) => (renderEnglishRun ? directionOf(text) : undefined);
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  let i = 0;
  let key = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*]\s+/, ""));
        i++;
      }
      blocks.push(
        <ul key={key++} className="list-disc ps-5 my-1 space-y-0.5">
          {items.map((it, idx) => (
            <li key={idx} dir={dirOf(it)}>{renderInline(it, renderArabicRun, renderEnglishRun)}</li>
          ))}
        </ul>,
      );
      continue;
    }
    if (line.trim() === "") {
      i++;
      continue;
    }
    if (isRule(line)) {
      blocks.push(<hr key={key++} className="my-3 border-border" />);
      i++;
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() !== "" && !isRule(lines[i]) && !/^\s*[-*]\s+/.test(lines[i])) {
      para.push(lines[i]);
      i++;
    }
    blocks.push(
      <p key={key++} dir={dirOf(para.join(" "))} className="my-1">
        {para.map((l, idx) => (
          <span key={idx}>
            {renderInline(l, renderArabicRun, renderEnglishRun)}
            {idx < para.length - 1 && <br />}
          </span>
        ))}
      </p>,
    );
  }
  return <>{blocks}</>;
}
