import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { MessageSquarePlus, Bug, Lightbulb, HelpCircle, Heart, MoreHorizontal, Loader2, Camera, X } from "lucide-react";
import { toJpeg } from "html-to-image";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useBetaTester } from "@/hooks/useBetaTester";
import { useDialect } from "@/contexts/DialectContext";
import { cn } from "@/lib/utils";
import { OPEN_FEEDBACK_EVENT, feedbackInMenuFlag } from "./openFeedback";

type FeedbackType = "bug" | "idea" | "confusing" | "praise" | "other";

const TYPES: { value: FeedbackType; label: string; icon: typeof Bug; color: string }[] = [
  { value: "bug", label: "خلل", icon: Bug, color: "bg-destructive/10 text-destructive border-destructive/30" },
  { value: "idea", label: "فكرة", icon: Lightbulb, color: "bg-accent/10 text-accent-ink border-accent/30" },
  { value: "confusing", label: "مربك", icon: HelpCircle, color: "bg-tint-firoza text-primary border-primary/30" },
  { value: "praise", label: "إطراء", icon: Heart, color: "bg-tint-sage text-success-ink border-success/30" },
  { value: "other", label: "غير ذلك", icon: MoreHorizontal, color: "bg-muted text-muted-foreground border-border" },
];

// Keep a small rolling buffer of recent console errors for context.
const recentErrors: string[] = [];
if (typeof window !== "undefined" && !(window as any).__feedbackErrorHook) {
  (window as any).__feedbackErrorHook = true;
  const origError = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    try {
      const line = args
        .map((a) => (a instanceof Error ? `${a.name}: ${a.message}` : typeof a === "string" ? a : JSON.stringify(a)))
        .join(" ")
        .slice(0, 500);
      recentErrors.push(`[${new Date().toISOString()}] ${line}`);
      if (recentErrors.length > 20) recentErrors.shift();
    } catch {
      /* ignore */
    }
    origError(...args);
  };
}

export function FeedbackWidget() {
  const { user } = useAuth();
  const { isBetaTester } = useBetaTester();
  const { activeDialect } = useDialect();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<FeedbackType>("bug");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [includeShot, setIncludeShot] = useState(true);
  const [shot, setShot] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);

  const captureScreenshot = async () => {
    setCapturing(true);
    try {
      await new Promise((r) => setTimeout(r, 50));
      const dataUrl = await toJpeg(document.body, {
        quality: 0.7,
        cacheBust: true,
        pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
        backgroundColor: "#ffffff",
        filter: (node) => {
          if (!(node instanceof HTMLElement)) return true;
          if (node.getAttribute("data-feedback-ignore") === "true") return false;
          return true;
        },
      });
      // Downscale if too wide
      const img = new Image();
      img.src = dataUrl;
      await new Promise((res) => (img.onload = () => res(null)));
      const maxW = 1280;
      const ratio = img.width > maxW ? maxW / img.width : 1;
      const out = document.createElement("canvas");
      out.width = Math.round(img.width * ratio);
      out.height = Math.round(img.height * ratio);
      const ctx = out.getContext("2d");
      if (ctx) ctx.drawImage(img, 0, 0, out.width, out.height);
      setShot(out.toDataURL("image/jpeg", 0.7));
    } catch (e) {
      console.error("Screenshot failed:", e);
      toast.error("تعذّر التقاط الشاشة.");
    } finally {
      setCapturing(false);
    }
  };

  const openWithCapture = async () => {
    if (includeShot && !shot) {
      await captureScreenshot();
    }
    setOpen(true);
  };


  // Cmd/Ctrl + / to open
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "/") {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // The review session has no free corner: the button covered a rating there,
  // so its menu carries the row instead and asks for the sheet by event.
  const inMenu = feedbackInMenuFlag.useIsRaised();
  const openRef = useRef(openWithCapture);
  openRef.current = openWithCapture;
  useEffect(() => {
    const onOpen = () => void openRef.current();
    window.addEventListener(OPEN_FEEDBACK_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_FEEDBACK_EVENT, onOpen);
  }, []);

  const hidden = useMemo(() => {
    // Hide on auth / onboarding / admin (admin already has its own feedback admin page)
    return (
      pathname.startsWith("/auth") ||
      pathname.startsWith("/onboarding") ||
      pathname.startsWith("/admin") ||
      pathname.startsWith("/reset-password") ||
      pathname.startsWith("/print")
    );
  }, [pathname]);

  if (!user || !isBetaTester || hidden) return null;

  const submit = async () => {
    const trimmed = message.trim();
    if (trimmed.length < 3) {
      toast.error("اكتب تفاصيل أكثر من فضلك.");
      return;
    }
    setSubmitting(true);
    try {
      let screenshotPath: string | null = null;
      if (includeShot && shot) {
        try {
          const blob = await (await fetch(shot)).blob();
          const path = `${user.id}/${crypto.randomUUID()}.jpg`;
          const { error: upErr } = await supabase.storage
            .from("feedback-screenshots")
            .upload(path, blob, { contentType: "image/jpeg", upsert: false });
          if (upErr) throw upErr;
          screenshotPath = path;
        } catch (e) {
          console.error("Screenshot upload failed:", e);
          toast.error("لم تُرفع الصورة، سنرسل بدونها.");
        }
      }
      const ctx = {
        dialect: activeDialect,
        viewport: typeof window !== "undefined" ? `${window.innerWidth}x${window.innerHeight}` : null,
        userAgent: typeof navigator !== "undefined" ? navigator.userAgent : null,
        language: typeof navigator !== "undefined" ? navigator.language : null,
        appVersion: (import.meta.env.VITE_APP_VERSION as string | undefined) ?? null,
        recentErrors: recentErrors.slice(-10),
      };
      const { error } = await supabase.from("beta_feedback").insert({
        user_id: user.id,
        type,
        message: trimmed,
        route: pathname,
        context: ctx as never,
        screenshot_url: screenshotPath,
      });
      if (error) throw error;
      toast.success("شكراً، وصلتنا ملاحظتك!");
      setMessage("");
      setType("bug");
      setShot(null);
      setOpen(false);
    } catch (err) {
      console.error("Failed to send feedback:", err);
      toast.error("لم تصل الملاحظة. حاول مرة أخرى.");
    } finally {
      setSubmitting(false);
    }
  };


  return (
    <>
      {!inMenu && <button
        type="button"
        data-feedback-ignore="true"
        onClick={openWithCapture}
        aria-label="أرسل ملاحظة"
        className={cn(
          "fixed z-40 end-3 bottom-[calc(env(safe-area-inset-bottom)+6rem)] md:end-6 lg:bottom-6",
          "h-12 w-12 rounded-full shadow-lg",
          "bg-primary text-primary-foreground hover:bg-primary/90",
          "flex items-center justify-center transition-transform active:scale-95",
        )}
      >
        {capturing ? <Loader2 className="h-5 w-5 animate-spin" /> : <MessageSquarePlus className="h-5 w-5" />}
      </button>}

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent data-feedback-ignore="true" side="bottom" className="rounded-t-2xl max-h-[85vh] overflow-y-auto">

          <SheetHeader className="text-start">
            <SheetTitle>أرسل ملاحظة</SheetTitle>
            <SheetDescription>
              Tell us what's broken, confusing, or great. We'll see your current page and dialect automatically.
            </SheetDescription>
          </SheetHeader>

          <div className="mt-4 space-y-4">
            <div>
              <div className="text-sm font-medium mb-2">النوع</div>
              <div className="flex flex-wrap gap-2">
                {TYPES.map((t) => {
                  const Icon = t.icon;
                  const active = type === t.value;
                  return (
                    <button
                      key={t.value}
                      type="button"
                      onClick={() => setType(t.value)}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition",
                        active ? t.color : "bg-background text-muted-foreground border-border hover:bg-muted",
                      )}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label htmlFor="fb-msg" className="text-sm font-medium block mb-2">
                ماذا حدث؟
              </label>
              <Textarea
                id="fb-msg"
                value={message}
                onChange={(e) => setMessage(e.target.value.slice(0, 4000))}
                placeholder="ماذا حدث، وماذا توقّعت، وكيف نكرّر المشكلة…"
                rows={5}
                autoFocus
              />
              <div className="mt-1 text-xs text-muted-foreground text-end">{message.length}/4000</div>
            </div>

            <div className="rounded-md border bg-muted/30 p-3 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Camera className="h-4 w-4 text-muted-foreground" />
                  <span className="text-sm font-medium">أرفق لقطة شاشة</span>
                </div>
                <Switch
                  checked={includeShot}
                  onCheckedChange={(v) => {
                    setIncludeShot(v);
                    if (!v) setShot(null);
                  }}
                />
              </div>
              {includeShot && (
                <div className="space-y-2">
                  {shot ? (
                    <div className="relative">
                      <img
                        src={shot}
                        alt="معاينة اللقطة"
                        className="w-full max-h-48 object-contain rounded-md border bg-background"
                      />
                      <button
                        type="button"
                        onClick={() => setShot(null)}
                        className="absolute top-1 right-1 h-6 w-6 rounded-full bg-background/90 border flex items-center justify-center hover:bg-background"
                        aria-label="احذف اللقطة"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="text-xs text-muted-foreground">
                      لم نلتقط صورة. تُخفى الأداة نفسها من اللقطة.
                    </div>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={async () => {
                      setOpen(false);
                      // Wait for sheet close animation so it isn't in the capture
                      await new Promise((r) => setTimeout(r, 250));
                      await captureScreenshot();
                      setOpen(true);
                    }}
                    disabled={capturing}
                  >
                    {capturing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin me-1.5" />
                    ) : (
                      <Camera className="h-3.5 w-3.5 me-1.5" />
                    )}
                    {shot ? "أعد الالتقاط" : "التقط لقطة"}
                  </Button>
                </div>
              )}
            </div>

            <div className="text-xs text-muted-foreground bg-muted/50 rounded-md px-3 py-2">
              Attached automatically: page <span className="font-mono">{pathname}</span> · {activeDialect} · viewport · last console errors
            </div>


            <div className="flex justify-end gap-2 pt-2">
              <Button variant="ghost" onClick={() => setOpen(false)} disabled={submitting}>
                Cancel
              </Button>
              <Button onClick={submit} disabled={submitting || message.trim().length < 3}>
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : "أرسل الملاحظة"}
              </Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
