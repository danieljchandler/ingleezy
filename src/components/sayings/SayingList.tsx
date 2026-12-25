import { Bookmark, BookmarkCheck, Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ArabicText } from "@/components/course/ArabicText";
import { SayButton } from "@/components/course/SayButton";
import type { Saying, SayingGroup } from "@/data/sayings";
import { useAuth } from "@/hooks/useAuth";
import { DUPLICATE_WORD_MESSAGE, useAddUserVocabulary } from "@/hooks/useUserVocabulary";

interface SayingListProps {
  groups: readonly SayingGroup[];
  /** Kept with a saved card, so it is known where the word came from. */
  source: string;
}

/** Groups of Arabic beside the English said at the same moment. Hear each; save it when signed in. */
export function SayingList({ groups, source }: SayingListProps) {
  return (
    <div className="space-y-9">
      {groups.map((group) => (
        <section key={group.id} aria-labelledby={`sayings-${group.id}`}>
          <div data-no-translate className="flex items-baseline justify-between gap-3 border-b border-foreground/70 pb-1.5">
            <h2 id={`sayings-${group.id}`} lang="ar" className="font-sans text-lg font-semibold leading-7">{group.title}</h2>
            <span lang="en" dir="ltr" className="font-english text-[15px] text-muted-foreground">{group.word}</span>
          </div>
          <ul>
            {group.items.map((item) => <Row key={item.ar} item={item} source={source} />)}
          </ul>
        </section>
      ))}
    </div>
  );
}

function Row({ item, source }: { item: Saying; source: string }) {
  const { isAuthenticated } = useAuth();
  const add = useAddUserVocabulary();
  const [saved, setSaved] = useState(false);

  const save = () =>
    add.mutate(
      { word_arabic: item.ar, word_english: item.en, source },
      {
        onSuccess: () => {
          setSaved(true);
          toast.success("حُفظت في كلماتي");
        },
        onError: (err) => {
          // Already in the deck is where the learner wanted it.
          if (err.message === DUPLICATE_WORD_MESSAGE) setSaved(true);
          else toast.error("تعذّر الحفظ. حاول مجدداً.");
        },
      },
    );

  return (
    <li className="border-b border-border py-3">
      <p data-no-translate lang="ar" className="text-[15px] leading-7 text-muted-foreground">{item.ar}</p>
      <div className="flex items-center gap-1">
        <p data-no-translate dir="ltr" lang="en" className="order-last min-w-0 flex-1 text-start font-english text-[19px] font-semibold leading-7">{item.en}</p>
        <SayButton text={item.en.replace(/[…]/g, "")} />
        {isAuthenticated && (
          <button
            type="button"
            onClick={save}
            disabled={saved || add.isPending}
            aria-label={saved ? `محفوظة: ${item.en}` : `احفظ: ${item.en}`}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:text-foreground"
          >
            {add.isPending ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : saved ? <BookmarkCheck className="h-5 w-5" aria-hidden /> : <Bookmark className="h-5 w-5" aria-hidden />}
          </button>
        )}
      </div>
      {item.noMatch && <p className="mt-1 text-[13px] font-semibold leading-6">لا مقابل لها بالإنجليزية</p>}
      {item.note && <p data-no-translate lang="ar" className="mt-0.5 text-[15px] leading-7"><ArabicText>{item.note}</ArabicText></p>}
    </li>
  );
}
