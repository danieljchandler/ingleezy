import type { ReactNode } from "react";

/**
 * Tiny markdown renderer for AI replies.
 * Handles: paragraphs, line breaks, **bold**, *italic*, `code`, and simple - / * bullet lists.
 * Skipping react-markdown saves ~35 kB gz on this chunk.
 *
 * `renderArabicRun`, when provided, receives each run of Arabic script inside
 * plain text so the host can make it interactive (tappable words); by default
 * Arabic renders as ordinary text. `renderEnglishRun` is the same for runs of
 * English, which is what the tutor's Arabic explanations quote.
 */

export type RenderArabicRun = (text: string, ctx: { block: string }) => ReactNode;

export type RenderEnglishRun = (text: string) => ReactNode;

// A stretch of English with its own punctuation and digits, so that "Hi! How are
// you?" inside an Arabic line is one run and keeps its order.
const ENGLISH_RUN = /[A-Za-z](?:[A-Za-z0-9'’\-\s.,!?;:$£€%&/()"“”]*[A-Za-z0-9.!?%])?/g;

interface RunRenderers {
  arabic?: RenderArabicRun;
  english?: RenderEnglishRun;
}

// A run of Arabic script plus the punctuation/spaces that join it.
const ARABIC_RUN = /[؀-ۿ][؀-ۿ\s،؟ـ]*/g;

function renderText(
  text: string,
  block: string,
  { arabic: renderArabicRun, english: renderEnglishRun }: RunRenderers,
  keyStart: number,
): { nodes: ReactNode[]; key: number } {
  let key = keyStart;
  if (!renderArabicRun && !renderEnglishRun) return { nodes: [text], key };
  const nodes: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(renderEnglishRun ? ENGLISH_RUN : ARABIC_RUN)) {
    if (match.index > last) nodes.push(text.slice(last, match.index));
    nodes.push(
      renderEnglishRun ? (
        // Isolated, so the Arabic around it cannot reorder it.
        <bdi key={key++}>{renderEnglishRun(match[0])}</bdi>
      ) : (
        <span key={key++}>{renderArabicRun?.(match[0], { block })}</span>
      ),
    );
    last = match.index + match[0].length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return { nodes, key };
}

export function renderInline(
  text: string,
  renderArabicRun?: RenderArabicRun,
  renderEnglishRun?: RenderEnglishRun,
): ReactNode[] {
  const runs: RunRenderers = { arabic: renderArabicRun, english: renderEnglishRun };
  const nodes: ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  const pushText = (t: string) => {
    const r = renderText(t, text, runs, key);
    key = r.key;
    nodes.push(...r.nodes);
  };
  while ((match = regex.exec(text)) !== null) {
    if (match.index > last) pushText(text.slice(last, match.index));
    const tok = match[0];
    if (tok.startsWith("**")) {
      const r = renderText(tok.slice(2, -2), text, runs, 0);
      nodes.push(<strong key={key++}>{r.nodes}</strong>);
    } else if (tok.startsWith("`")) {
      nodes.push(
        <code key={key++} className="rounded bg-muted px-1 py-0.5 text-[0.85em]">
          {tok.slice(1, -1)}
        </code>,
      );
    } else {
      const r = renderText(tok.slice(1, -1), text, runs, 0);
      nodes.push(<em key={key++}>{r.nodes}</em>);
    }
    last = regex.lastIndex;
  }
  if (last < text.length) pushText(text.slice(last));
  return nodes;
}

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
  const dir = renderEnglishRun ? "auto" : undefined;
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
            <li key={idx} dir={dir}>{renderInline(it, renderArabicRun, renderEnglishRun)}</li>
          ))}
        </ul>,
      );
      continue;
    }
    if (line.trim() === "") {
      i++;
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() !== "" && !/^\s*[-*]\s+/.test(lines[i])) {
      para.push(lines[i]);
      i++;
    }
    blocks.push(
      <p key={key++} dir={dir} className="my-1">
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
