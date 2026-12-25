import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { Sparkles } from "lucide-react";
import { useAiAssistant } from "@/contexts/AiAssistantContext";
import { useAskAiFabVisible } from "@/hooks/useAskAiFab";
import { useAuth } from "@/hooks/useAuth";
import { isAssistantOffRoute } from "@/lib/assistantRoutes";
import { cn } from "@/lib/utils";

/**
 * Floating "Ask AI" button for the full-screen pages that hide the dock.
 * Wherever the dock is on screen its middle slot is Ask, and this steps aside
 * (useHideAskAiFab). It stacks above the feedback button.
 *
 * Cmd/Ctrl+K opens the assistant from anywhere it is on (Cmd+/ belongs to
 * feedback). Must do no fetching on mount: the route sweep renders every page.
 */
export function AskAiFab({ className }: { className?: string }) {
  const { openChat, isOpen, close } = useAiAssistant();
  const { isAuthenticated } = useAuth();
  const { pathname } = useLocation();
  const visible = useAskAiFabVisible();
  const enabled = isAuthenticated && !isAssistantOffRoute(pathname);

  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (isOpen) close();
        else openChat();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled, isOpen, openChat, close]);

  if (!visible) return null;

  return (
    <button
      type="button"
      aria-label="اسأل الذكاء"
      data-feedback-ignore="true"
      onClick={() => openChat()}
      className={cn(
        // The inline end (left in RTL) is where Arabic lines run out short.
        "fixed end-3 z-40 flex items-center justify-center gap-1.5 rounded-full",
        "bg-primary text-primary-foreground shadow-lg transition-transform hover:scale-105",
        "md:end-6",
        // These routes hide the dock, and a SessionFrame puts a full-width
        // primary action along the bottom, so the button sits above it.
        "bottom-[calc(env(safe-area-inset-bottom)+9rem)] md:bottom-24",
        "h-11 w-11 md:w-auto md:pe-3 md:ps-2.5",
        className,
      )}
    >
      <Sparkles className="h-5 w-5 shrink-0 md:h-4 md:w-4" />
      <span className="hidden text-[13px] font-semibold leading-none md:inline">اسأل الذكاء</span>
    </button>
  );
}
