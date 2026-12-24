import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { WordArt } from "@/components/caption";
import { dialectName, difficultyName } from "@/lib/watch";

export interface ShelfStory {
  id: string;
  title: string;
  titleArabic?: string | null;
  /** One line under the titles: what it is about, or who wrote it. */
  detail?: ReactNode;
  difficulty?: string | null;
  dialect?: string | null;
  minutes?: number | null;
  cover?: string | null;
  audio?: boolean;
}

/** The stories in a list, two to a row where there is room. */
export function StoryShelf({ stories, linkTo }: { stories: ShelfStory[]; linkTo: (id: string) => string }) {
  return (
    <ul className="border-t border-border lg:grid lg:grid-cols-2 lg:gap-x-10">
      {stories.map((story) => (
        <li key={story.id} className="border-b border-border">
          <StoryRow story={story} to={linkTo(story.id)} />
        </li>
      ))}
    </ul>
  );
}

/**
 * One story: its cover (or its first word drawn big), its English title, and
 * the three things a reader chooses by, which are level, length and dialect.
 */
function StoryRow({ story, to }: { story: ShelfStory; to: string }) {
  const facts = [
    difficultyName(story.difficulty),
    story.minutes ? `${story.minutes} د قراءة` : "",
    story.audio ? "صوت" : "",
    dialectName(story.dialect),
  ].filter(Boolean);
  const firstWord = story.title.replace(/^(the|a|an)\s+/i, "").split(/\s+/)[0] || "Story";
  return (
    <Link
      to={to}
      className="group flex min-h-[104px] items-center gap-4 py-4 text-foreground no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {story.cover ? (
        <img
          src={story.cover}
          alt=""
          loading="lazy"
          draggable={false}
          className="h-[72px] w-24 shrink-0 select-none rounded-2xl object-cover"
        />
      ) : (
        <span className="flex h-[72px] w-24 shrink-0 items-center rounded-2xl bg-card px-3">
          <span className="block w-full [container-type:inline-size]">
            <WordArt word={firstWord} max={1.4} />
          </span>
        </span>
      )}
      <span className="min-w-0 flex-1">
        {/* The learner's own text to read: English stays English, Arabic stays Arabic. */}
        <span data-no-translate className="block">
          <h3 className="text-[17px] font-bold leading-6 group-hover:text-accent-ink">
            {/* Inline, so the title starts beside its cover in both directions. */}
            <span dir="ltr" lang="en" className="inline-block font-english">{story.title}</span>
          </h3>
          {story.titleArabic && (
            <span className="block text-[15px] leading-6 text-muted-foreground">{story.titleArabic}</span>
          )}
        </span>
        {story.detail && <span className="line-clamp-2 text-[13px] leading-5 text-muted-foreground">{story.detail}</span>}
        <span className="mt-1 flex flex-wrap gap-x-2 text-[13px] leading-5 text-muted-foreground">
          {facts.map((fact, i) => (
            <span key={fact} className="flex gap-2">
              {i > 0 && <span aria-hidden>·</span>}
              <span>{fact}</span>
            </span>
          ))}
        </span>
      </span>
    </Link>
  );
}
