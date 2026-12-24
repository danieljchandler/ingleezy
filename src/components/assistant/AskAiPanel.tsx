import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { ArrowLeft, History, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAiAssistant, type AssistantTab } from "@/contexts/AiAssistantContext";
import { useAuth } from "@/hooks/useAuth";
import { useKeyboardInset } from "@/hooks/useKeyboardInset";
import { buildPagePayload } from "@/lib/pageAiContext";
import { cn } from "@/lib/utils";
import { AskAiContextCard } from "./AskAiContextCard";
import { ChatTab } from "./ChatTab";
import { ConversationList } from "./ConversationList";
import { VoiceTab } from "./VoiceTab";

/**
 * The global Ask AI panel. Mounted once (in App.tsx); opened by the FAB, the
 * Ask AI chips, or Cmd/Ctrl+K. Chat and Voice share the same seed and page
 * context, so "ask about this sentence" works in either mode.
 *
 * Deliberately non-modal: the learner has to keep seeing (and using) the thing
 * they're asking about. On mobile it's a bottom sheet that peeks at 56dvh so
 * the video or passage stays visible above it, expandable to 92dvh for long
 * answers; on desktop it's a rail at the inline end (the dock's rail is at the
 * start) with no scrim over the page. The
 * mobile/desktop split is pure CSS — branching on a JS breakpoint would remount
 * the subtree on rotation and drop a live voice call.
 */

/** How much of the screen the mobile sheet takes. */
type Snap = "peek" | "full";

export function AskAiPanel() {
  const {
    isOpen,
    close,
    activeTab,
    setActiveTab,
    seed,
    clearSeed,
    newChat,
    messages,
    pageContext,
  } = useAiAssistant();
  const { pathname } = useLocation();
  const { user } = useAuth();

  const pagePayload = useMemo(
    () => buildPagePayload(pathname, pageContext),
    [pathname, pageContext],
  );

  // Local, not context: AssistantMount keeps this component mounted for the
  // rest of the session, so the choice already survives close/reopen.
  const [snap, setSnap] = useState<Snap>("peek");
  const promoteToFull = useCallback(() => setSnap("full"), []);
  // An action card opened a page: step down so the learner can see it.
  const showPage = useCallback(() => setSnap("peek"), []);
  const [showHistory, setShowHistory] = useState(false);
  const kbInset = useKeyboardInset(isOpen);

  // An answer needs reading room. Once, when the conversation starts: after
  // that the height is the learner's.
  const talking = messages.length > 0;
  useEffect(() => {
    if (talking) setSnap("full");
  }, [talking]);

  useEffect(() => {
    if (!isOpen) setShowHistory(false);
  }, [isOpen]);

  // A live call needs the transcript and the call controls; peek can't hold both.
  useEffect(() => {
    if (isOpen && activeTab === "voice") setSnap("full");
  }, [isOpen, activeTab]);

  // Swipe the handle to resize, in addition to tapping it. Bound to the handle
  // only — on the body it would fight the transcript's own scrolling.
  const dragStartY = useRef<number | null>(null);
  const draggedRef = useRef(false);

  const onHandlePointerDown = (e: React.PointerEvent) => {
    dragStartY.current = e.clientY;
    draggedRef.current = false;
  };

  const onHandlePointerUp = (e: React.PointerEvent) => {
    const start = dragStartY.current;
    dragStartY.current = null;
    if (start === null) return;
    const dy = e.clientY - start;
    if (Math.abs(dy) <= 40) return; // a tap — let onClick toggle instead
    // Mark it so the click that follows this drag doesn't toggle it straight back.
    draggedRef.current = true;
    if (dy < 0) setSnap("full");
    else if (dy > 120 && snap === "peek") close();
    else setSnap("peek");
  };

  const onHandleClick = () => {
    if (draggedRef.current) {
      draggedRef.current = false;
      return;
    }
    setSnap((s) => (s === "full" ? "peek" : "full"));
  };

  const startNew = () => {
    newChat();
    setShowHistory(false);
  };

  return (
    <Sheet modal={false} open={isOpen} onOpenChange={(open) => !open && close()}>
      <SheetContent
        side="none"
        showClose={false}
        hideOverlay
        data-feedback-ignore="true"
        // A non-modal Radix dialog still dismisses on an outside pointer down.
        // Left alone, tapping the video to pause it would close the panel —
        // exactly the interaction this layout exists to allow.
        onPointerDownOutside={(e) => e.preventDefault()}
        onInteractOutside={(e) => e.preventDefault()}
        // Don't pull focus into the composer on a phone: the keyboard would
        // open immediately and swallow the peek. Read matchMedia directly —
        // useIsMobile reports false on its first render.
        onOpenAutoFocus={(e) => {
          if (window.matchMedia?.("(max-width: 639px)").matches) e.preventDefault();
        }}
        style={
          kbInset
            ? { bottom: kbInset, maxHeight: `calc(100dvh - ${kbInset}px - 0.5rem)` }
            : undefined
        }
        className={cn(
          "flex flex-col gap-0 p-0 focus:outline-none",
          "bg-background",
          "transition-[height] duration-300 ease-lahja motion-reduce:transition-none",
          "data-[state=open]:duration-300 data-[state=closed]:duration-300",
          // Mobile: a bottom sheet that leaves the page visible above it.
          "max-sm:inset-x-0 max-sm:bottom-0 max-sm:top-auto max-sm:w-full",
          "max-sm:rounded-t-[28px] max-sm:border-t max-sm:shadow-[0_-8px_30px_-12px_rgba(0,0,0,0.35)]",
          "max-sm:data-[state=open]:slide-in-from-bottom max-sm:data-[state=closed]:slide-out-to-bottom",
          // Static literals so Tailwind's scanner emits both heights.
          snap === "full" ? "max-sm:h-[92dvh]" : "max-sm:h-[56dvh]",
          // Desktop: a rail at the inline end, no scrim over the page.
          "sm:inset-y-0 sm:end-0 sm:h-full sm:w-full sm:max-w-md",
          "sm:rounded-none sm:border-s sm:shadow-2xl",
          "sm:ltr:data-[state=open]:slide-in-from-right sm:ltr:data-[state=closed]:slide-out-to-right",
          "sm:rtl:data-[state=open]:slide-in-from-left sm:rtl:data-[state=closed]:slide-out-to-left",
        )}
      >
        <button
          type="button"
          aria-expanded={snap === "full"}
          aria-controls="ask-ai-body"
          aria-label={snap === "full" ? "صغّر اللوحة" : "كبّر اللوحة"}
          onClick={onHandleClick}
          onPointerDown={onHandlePointerDown}
          onPointerUp={onHandlePointerUp}
          className="group flex h-8 w-full shrink-0 touch-none items-center justify-center sm:hidden"
        >
          <span className="h-1.5 w-10 rounded-full bg-muted-foreground/40 transition-colors group-active:bg-muted-foreground" />
        </button>

        <SheetHeader className="shrink-0 space-y-2 border-b border-border px-4 pb-3 text-start sm:pt-3 sm:text-start">
          <div className="flex items-center">
            <SheetTitle className="me-auto text-xl font-semibold leading-8">اسأل الذكاء</SheetTitle>
            {talking && (
              <Button type="button" variant="ghost" size="icon" aria-label="محادثة جديدة" onClick={startNew}>
                <Plus />
              </Button>
            )}
            {user && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="المحادثات السابقة"
                aria-expanded={showHistory}
                onClick={() => {
                  setShowHistory((open) => !open);
                  promoteToFull();
                }}
              >
                <History />
              </Button>
            )}
            <Button type="button" variant="ghost" size="icon" aria-label="أغلق اسأل الذكاء" className="-me-2" onClick={close}>
              <X />
            </Button>
          </div>

          <SheetDescription className="sr-only">تحدّث مع المعلّم عن أي شيء تراه في التطبيق، كتابةً أو بصوتك.</SheetDescription>

          <AskAiContextCard seed={seed} payload={pagePayload} pageKind={pageContext?.kind} onClearSeed={clearSeed} />

          <Tabs
            value={activeTab}
            onValueChange={(v) => {
              setShowHistory(false);
              setActiveTab(v as AssistantTab);
            }}
          >
            <TabsList className="grid h-11 w-full grid-cols-2">
              <TabsTrigger value="chat">محادثة</TabsTrigger>
              <TabsTrigger value="voice">مكالمة مباشرة</TabsTrigger>
            </TabsList>
          </Tabs>
        </SheetHeader>

        {/*
          This wrapper must stay unconditional. Swapping the element structure
          around the tab body remounts it, and remounting VoiceTab runs its
          cleanup — which hangs up a live call.
        */}
        <div id="ask-ai-body" className="relative flex min-h-0 flex-1 flex-col">
          {activeTab === "chat" ? <ChatTab onComposerFocus={promoteToFull} onNavigate={showPage} /> : <VoiceTab />}

          {/* Over the body, never in place of it, for the same reason. */}
          {showHistory && (
            <section aria-label="المحادثات السابقة" className="absolute inset-0 z-10 flex flex-col bg-background">
              <div className="flex shrink-0 items-center gap-1 px-2 pt-2">
                <Button type="button" variant="ghost" size="icon" aria-label="ارجع إلى المحادثة" onClick={() => setShowHistory(false)}>
                  <ArrowLeft />
                </Button>
                <h2 className="text-base font-semibold">المحادثات السابقة</h2>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
                <ConversationList onOpened={() => setShowHistory(false)} />
              </div>
            </section>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
