import { Link } from "react-router-dom";
import { InterfaceLanguagePicker } from "@/components/i18n/InterfaceLanguagePicker";

// On touch each link is a 44px target (Apple's minimum). The padding takes the place
// of part of the gap between them, so the words sit about where they did. A mouse
// keeps the plain text links.
const linkClass =
  "inline-flex items-center justify-center coarse:min-h-11 coarse:min-w-11 coarse:px-2 hover:text-foreground hover:underline transition-colors";

/**
 * Global footer with legal links + contact.
 * Lightweight, no shadcn deps so it can be used on auth/landing pages.
 */
export function Footer() {
  return (
    <footer className="mt-12 pt-6 pb-8 border-t border-border/60">
      <div className="mb-4">
        <InterfaceLanguagePicker compact />
      </div>
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-muted-foreground">
        <p>© {new Date().getFullYear()} إنجليزي — الإنجليزية للناطقين بالعربية.</p>
        <nav className="flex items-center gap-4 coarse:gap-2">
          <Link to="/terms" className={linkClass}>
            الشروط
          </Link>
          <Link to="/privacy" className={linkClass}>
            الخصوصية
          </Link>
          <a href="mailto:hello@ingleezy.app" className={linkClass}>
            تواصل معنا
          </a>
        </nav>
      </div>
    </footer>
  );
}
