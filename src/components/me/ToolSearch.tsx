import { useId, useState, useSyncExternalStore } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { isEnglishChrome, loadInterfaceLanguage, subscribeInterfaceLanguage } from "@/lib/interfaceLanguage";
import { searchTools } from "@/lib/toolIndex";
import { cn } from "@/lib/utils";

/**
 * Every tool, from first letter to last, behind one search box.
 *
 * The list stays shut until it is asked for: whoever wants it is looking for
 * one named thing, and typing two letters finds it.
 */
export function ToolSearch({ signedIn, admin }: { signedIn: boolean; admin: boolean }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const language = useSyncExternalStore(subscribeInterfaceLanguage, loadInterfaceLanguage, loadInterfaceLanguage);
  const headingId = useId();
  const listId = useId();
  const results = searchTools(query, { signedIn, admin }, { english: isEnglishChrome(language) });
  const showing = open || query.trim() !== "";

  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId} className="border-b border-foreground/70 pb-1.5 font-sans text-lg font-semibold leading-7">
        كل الأدوات
      </h2>
      <label className="relative mt-3 block">
        <span className="sr-only">ابحث في كل الأدوات</span>
        <Search className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="ابحث باسم الأداة"
          className="h-12 ps-10"
        />
      </label>
      <button
        type="button"
        aria-expanded={showing}
        aria-controls={listId}
        disabled={query.trim() !== ""}
        onClick={() => setOpen((o) => !o)}
        className="mt-1 flex min-h-11 items-center gap-1.5 text-sm font-semibold text-foreground hover:text-accent-ink disabled:hidden"
      >
        {open ? "أخفِ القائمة" : "اعرض الكل بالترتيب"}
        <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      <div id={listId}>
        {showing && results.length === 0 && (
          <p role="status" className="py-4 text-sm leading-6 text-muted-foreground">لا توجد أداة بهذا الاسم. جرّب كلمة أقصر.</p>
        )}
        {showing && results.length > 0 && (
          <ul className="lg:grid lg:grid-cols-2 lg:gap-x-10">
            {results.map((tool) => (
              <li key={tool.to}>
                <Link
                  to={tool.to}
                  className="flex min-h-12 items-center justify-between gap-3 border-b border-border py-2.5 text-foreground no-underline hover:border-foreground/40"
                >
                  <span className="text-[15px] font-medium leading-6">{tool.label}</span>
                  <span className="shrink-0 text-xs leading-5 text-muted-foreground">{tool.home}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
