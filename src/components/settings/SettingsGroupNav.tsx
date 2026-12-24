import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import type { SettingsGroupMeta } from "./SettingsGroup";

/**
 * The list of the page's groups: beside the settings from lg, a strip of
 * chips above them on a phone.
 *
 * Plain anchors, so every setting stays in the document and Ctrl+F still works.
 */
export function SettingsGroupNav({ groups, className }: { groups: readonly SettingsGroupMeta[]; className?: string }) {
  const [activeId, setActiveId] = useState<string | null>(null);

  useEffect(() => {
    // Without an observer the list still works; it just does not highlight.
    if (typeof IntersectionObserver === "undefined") return;
    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        }
        // The topmost group in the band wins; none in it keeps the last answer.
        const first = groups.find((group) => visible.has(group.id));
        if (first) setActiveId(first.id);
      },
      // A band across the upper third: with the whole window, short groups all match at once.
      { rootMargin: "-15% 0px -70% 0px" },
    );
    for (const group of groups) {
      const el = document.getElementById(group.id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [groups]);

  return (
    <nav aria-label="أقسام الإعدادات" className={cn("lg:sticky lg:top-6 lg:self-start", className)}>
      <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0 lg:block lg:space-y-1 [&::-webkit-scrollbar]:hidden">
        {groups.map(({ id, label }) => {
          const active = activeId === id;
          return (
            <li key={id} className="shrink-0">
              <a
                href={`#${id}`}
                aria-current={active ? "true" : undefined}
                className={cn(
                  "flex min-h-11 items-center whitespace-nowrap rounded-full border px-4 text-sm no-underline transition-colors",
                  "lg:rounded-xl lg:border-transparent lg:px-3",
                  active
                    ? "border-foreground font-semibold text-foreground lg:border-transparent lg:bg-card"
                    : "border-border text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
