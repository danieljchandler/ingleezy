import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { ADMIN_WIDTHS, type AdminWidth } from "./adminPage";

interface AdminHeaderProps {
  title: ReactNode;
  /** One line under the title: what the page is for, or whose words these are. */
  subtitle?: ReactNode;
  /** Beside the title: a count or a state. */
  badge?: ReactNode;
  /** The page's own actions. They wrap under the title on a phone. */
  actions?: ReactNode;
  /** The path the back link opens. */
  back?: string;
  /** The name of the page the back link opens. */
  backLabel?: string;
  /** Matches the page's <main>, so the title and the content share an edge. */
  width?: AdminWidth;
}

/**
 * The head of every admin page: a way back, the title, the page's actions, and
 * a rule under them. English and left to right, like the rest of the console.
 */
export function AdminHeader({
  title,
  subtitle,
  badge,
  actions,
  back = "/admin",
  backLabel = "Dashboard",
  width = "default",
}: AdminHeaderProps) {
  const navigate = useNavigate();
  return (
    <header className={`${ADMIN_WIDTHS[width]} pt-2`}>
      <div className="border-b border-foreground pb-4">
        <button
          type="button"
          aria-label={back === "/admin" ? "Back to admin dashboard" : `Back to ${backLabel}`}
          onClick={() => navigate(back)}
          className="-ms-1 inline-flex min-h-11 items-center gap-1.5 rounded px-1 text-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
          {backLabel}
        </button>
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div className="min-w-0 max-w-full">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h1 className="min-w-0 break-words font-heading text-2xl font-bold leading-tight sm:text-3xl">{title}</h1>
              {badge}
            </div>
            {subtitle && <div className="mt-1 max-w-2xl text-sm text-muted-foreground">{subtitle}</div>}
          </div>
          {actions && <div className="flex max-w-full flex-wrap items-center gap-2">{actions}</div>}
        </div>
      </div>
    </header>
  );
}
