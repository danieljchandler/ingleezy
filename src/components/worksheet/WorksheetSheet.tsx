import { Fragment, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { optionLetter, type Worksheet, type WordSearch } from "@/lib/worksheet";
import "./worksheet.css";

/**
 * One worksheet as it will be on paper: A4, black on white, the answers on a
 * page of their own.
 *
 * Every English line is left to right and every meaning right to left on the
 * element that holds the text, so both read correctly side by side.
 */
export function WorksheetSheet({ sheet }: { sheet: Worksheet }) {
  const { match, gaps, search, trace, translate } = sheet;
  // Numbered here, so leaving one out leaves no hole.
  const parts = [
    { title: "صِل الكلمة بمعناها", how: "اكتب حرف المعنى على الخط بجانب الكلمة.", body: <Match match={match} /> },
    gaps && { title: "أكمل الجملة", how: "اختر الكلمة المناسبة من الإطار واكتبها في الفراغ.", body: <Gaps gaps={gaps} /> },
    search && {
      title: "ابحث عن الكلمة",
      how: "جِد الكلمة الإنجليزية لكل معنى واكتبها. الكلمات من اليسار إلى اليمين أو من أعلى إلى أسفل أو مائلة.",
      body: <Search search={search} />,
    },
    trace.length > 0 && { title: "تتبّع الكلمة ثم اكتبها", how: "اكتب فوق الكلمة الرمادية، ثم اكتبها وحدك مرتين.", body: <Trace words={trace} /> },
    translate.length > 0 && {
      title: "اكتبها بالإنجليزية",
      how: "اكتب الكلمة الإنجليزية لكل معنى دون أن تنظر إلى كلماتك.",
      body: <Translate words={translate} />,
    },
  ].filter((part) => !!part);

  return (
    <article aria-label="ورقة التدريب" className="ws-sheet">
      <header className="ws-head">
        <h2>ورقة تدريب</h2>
        <div className="ws-fields">
          <span>الاسم</span>
          <span>تاريخ اليوم</span>
        </div>
      </header>
      {parts.map((part, i) => (
        <section key={part.title} className="ws-section">
          <h3>
            <bdi>{i + 1}</bdi>
            <span className="ms-2">{part.title}</span>
          </h3>
          <p>{part.how}</p>
          {part.body}
        </section>
      ))}

      <section aria-label="الإجابات" className="ws-key">
        <h2>الإجابات</h2>
        <Key title="صِل الكلمة بمعناها">
          <ol dir="ltr" className="ws-key-list ws-en">
            {match.words.map((word, i) => (
              <li key={word.word_english}>{`${i + 1}. ${optionLetter(match.order.indexOf(i))}`}</li>
            ))}
          </ol>
        </Key>
        {gaps && (
          <Key title="أكمل الجملة">
            <Numbered items={gaps.items.map((gap) => gap.answer)} />
          </Key>
        )}
        {search && (
          <Key title="ابحث عن الكلمة">
            <Numbered items={search.hidden.map((h) => h.english)} />
            <div dir="ltr" className="mt-2">
              <Grid search={search} answers />
            </div>
          </Key>
        )}
        {translate.length > 0 && (
          <Key title="اكتبها بالإنجليزية">
            <Numbered items={translate.map((word) => word.word_english)} />
          </Key>
        )}
      </section>
    </article>
  );
}

const Key = ({ title, children }: { title: string; children: ReactNode }) => (
  <section>
    <h3>{title}</h3>
    {children}
  </section>
);

const Numbered = ({ items }: { items: string[] }) => (
  <ol dir="ltr" className="ws-key-list ws-en">
    {items.map((item, i) => (
      <li key={i}>{`${i + 1}. ${item}`}</li>
    ))}
  </ol>
);

const Num = ({ children }: { children: ReactNode }) => <span className="ws-num ws-en">{children}</span>;

const Meaning = ({ children }: { children: string }) => (
  <span data-no-translate dir="rtl" lang="ar">
    {children}
  </span>
);

const Match = ({ match }: { match: Worksheet["match"] }) => (
  <div dir="ltr" className="ws-match">
    {match.words.map((word, i) => (
      <Fragment key={word.word_english}>
        <div className="ws-row">
          <Num>{i + 1}</Num>
          <span className="ws-en">{word.word_english}</span>
          <span className="ws-answer-box" />
        </div>
        <div dir="rtl" className="ws-row">
          <Num>{optionLetter(i)}</Num>
          <Meaning>{match.words[match.order[i]].word_arabic}</Meaning>
        </div>
      </Fragment>
    ))}
  </div>
);

const Gaps = ({ gaps }: { gaps: NonNullable<Worksheet["gaps"]> }) => (
  <div dir="ltr" className="ws-en">
    <div className="ws-bank">
      {gaps.bank.map((word) => (
        <span key={word}>{word}</span>
      ))}
    </div>
    {gaps.items.map((gap, i) => (
      <div key={i} className="ws-gap flex items-center gap-3">
        <Num>{i + 1}</Num>
        <p>
          {gap.before}
          <span className="ws-blank" />
          {gap.after}
        </p>
      </div>
    ))}
  </div>
);

const Search = ({ search }: { search: WordSearch }) => (
  <div dir="ltr" className="ws-search">
    <Grid search={search} />
    <ol dir="rtl">
      {search.hidden.map((word, i) => (
        <li key={word.english} className="ws-row">
          <Num>{i + 1}</Num>
          <Meaning>{word.arabic}</Meaning>
          <span className="ws-line" />
        </li>
      ))}
    </ol>
  </div>
);

function Grid({ search, answers = false }: { search: WordSearch; answers?: boolean }) {
  const hit = new Set(answers ? search.hidden.flatMap((h) => h.cells.map((cell) => cell.join())) : []);
  return (
    <table dir="ltr" data-no-translate aria-label={answers ? "حل شبكة الحروف" : "شبكة الحروف"} className="ws-grid ws-en">
      <tbody>
        {search.grid.map((row, r) => (
          <tr key={r}>
            {row.map((letter, c) => (
              <td key={c} className={cn(hit.has(`${r},${c}`) && "ws-hit")}>
                {letter}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const Trace = ({ words }: { words: string[] }) => (
  <div dir="ltr" className="ws-en">
    {words.map((word) => (
      <div key={word} className="ws-trace">
        <span className="ws-ghost">{word}</span>
        <span />
        <span />
      </div>
    ))}
  </div>
);

const Translate = ({ words }: { words: Worksheet["translate"] }) => (
  <ol>
    {words.map((word, i) => (
      <li key={word.word_english} className="ws-row">
        <Num>{i + 1}</Num>
        <Meaning>{word.word_arabic}</Meaning>
        <span className="ws-line" />
      </li>
    ))}
  </ol>
);
