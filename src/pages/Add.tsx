import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Check, Loader2, X } from "lucide-react";
import { WordRow } from "@/components/caption/WordRow";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { useAdminAuth } from "@/hooks/useAdminAuth";
import { usePageAiContext } from "@/contexts/AiAssistantContext";
import { PAGE_HINTS } from "@/lib/pageHints";
import { planAddLink, sharedLinkFromParams } from "@/lib/addLink";

const PAGE_HINT = PAGE_HINTS.add;

/**
 * The dock's plus: bring something into the app from one page.
 *
 * Ported from Hikaya's /add. The row that matters most is "paste a link": an
 * admin pastes a TikTok (or YouTube / Instagram) link and one tap creates the
 * Discover video and starts the English transcription pipeline on the server
 * (the ingest-shared-video function). Before this page existed the only way
 * in was the admin video form, which asks for the file as well as the link.
 *
 * Hikaya's file and recording rows are left out on purpose: they open
 * Transcribe, which this app keeps out of learner navigation until it has an
 * English ASR pipeline of its own (see routeReachability.test.ts, D3).
 */

type LinkState =
  | { name: "idle" }
  | { name: "working" }
  | { name: "done"; title: string; adminPath: string; alreadyExists: boolean }
  | { name: "failed"; message: string }
  | { name: "needs-admin" }
  | { name: "rejected" };

async function readInvokeError(err: unknown): Promise<string> {
  if (!err || typeof err !== "object") return String(err);
  const context = (err as { context?: Response }).context;
  if (context && typeof context.clone === "function") {
    try {
      const body = await context.clone().json();
      if (body?.message) return String(body.message);
      if (body?.detail) return String(body.detail);
      if (body?.error) return String(body.error);
    } catch {
      /* the message below stands */
    }
  }
  return (err as Error).message ?? "خطأ غير معروف";
}

const Add = () => {
  const navigate = useNavigate();
  const { isAdmin, loading: rolesLoading } = useAdminAuth();
  const [link, setLink] = useState("");
  const [text, setText] = useState("");
  const [state, setState] = useState<LinkState>({ name: "idle" });
  const [searchParams, setSearchParams] = useSearchParams();
  const [shared, setShared] = useState(false);

  // A link shared from the phone's share menu (manifest share_target) arrives
  // as ?url= / ?text= / ?title=. Put it in the field and drop the query, so a
  // reload doesn't refill it. Shared text with no link in it goes in the text
  // box. Nothing runs until the user taps a button.
  useEffect(() => {
    if (!searchParams.has("url") && !searchParams.has("text") && !searchParams.has("title")) return;
    const sharedLink = sharedLinkFromParams(searchParams);
    if (sharedLink) {
      setLink(sharedLink);
      setShared(true);
      setState({ name: "idle" });
    } else if (searchParams.get("text")?.trim()) {
      setText(searchParams.get("text")!.trim().slice(0, 4000));
    } else {
      setState({ name: "rejected" });
    }
    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);

  usePageAiContext(
    useMemo(
      () => ({
        kind: "page" as const,
        title: "Add",
        summary:
          "The learner is choosing what to bring into Ingleezy: a TikTok, YouTube or X link, a lesson with their tutor, or text to translate. Admins can paste a video link to add it to Discover in one step.",
      }),
      [],
    ),
  );

  const ingest = async (url: string) => {
    setState({ name: "working" });
    const { data, error } = await supabase.functions.invoke("ingest-shared-video", { body: { url } });
    if (error || !data?.success) {
      const message = error ? await readInvokeError(error) : String(data?.message ?? data?.error ?? "خطأ غير معروف");
      setState({ name: "failed", message });
      return;
    }
    setLink("");
    setState({
      name: "done",
      title: String(data.title ?? "فيديو بلا عنوان"),
      adminPath: String(data.adminPath ?? `/admin/videos/${data.videoId}/edit`),
      alreadyExists: !!data.alreadyExists,
    });
  };

  const onLink = () => {
    const plan = planAddLink(link, isAdmin);
    switch (plan.kind) {
      case "ingest-video":
        void ingest(plan.url);
        break;
      case "learn-from-x":
        navigate(`/learn-from-x?url=${encodeURIComponent(plan.url)}`);
        break;
      case "video-needs-admin":
        setState({ name: "needs-admin" });
        break;
      default:
        setState({ name: "rejected" });
    }
  };

  const working = state.name === "working";

  return (
    <AppShell wide>
      <PageHeader title="أضِف" word="Add" section="أدوات" hint={PAGE_HINT} subtitle="ماذا لديك؟" />

      <div className="space-y-8 lg:grid lg:grid-cols-2 lg:items-start lg:gap-10 lg:space-y-0">
        <section aria-labelledby="add-link">
          <h2 id="add-link" className="border-b border-foreground/70 pb-1.5 font-sans text-lg font-semibold leading-7">
            الصق رابطاً
          </h2>
          <form
            className="mt-3 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              onLink();
            }}
          >
            <Input
              dir="ltr"
              value={link}
              onChange={(e) => {
                setLink(e.target.value);
                setShared(false);
                if (state.name !== "working") setState({ name: "idle" });
              }}
              placeholder="https://"
              aria-label="الرابط"
              aria-describedby="add-link-help"
              inputMode="url"
              disabled={working}
              className="min-w-0 flex-1"
            />
            <Button type="submit" disabled={!link.trim() || working || rolesLoading}>
              {working ? <Loader2 className="animate-spin" aria-label="جارٍ الإضافة" /> : "أضِف"}
            </Button>
          </form>
          <p id="add-link-help" className="mt-2 text-[13px] leading-6 text-muted-foreground">
            رابط تيك توك أو يوتيوب أو منشور على X.
          </p>

          <div className="mt-3 empty:hidden">
            {shared && state.name === "idle" && (
              <p className="text-[15px] leading-7" role="status">
                وصل الرابط الذي شاركته. اضغط «أضِف» للمتابعة.
              </p>
            )}

            {working && (
              <p className="text-[15px] leading-7" role="status">
                ننشئ الفيديو ونبدأ استخراج الصوت وتفريغه…
              </p>
            )}

            {state.name === "done" && (
              <div className="space-y-3 rounded-3xl bg-card p-5" role="status">
                <p className="flex items-center gap-2 font-semibold">
                  <Check className="h-5 w-5 shrink-0 text-success" aria-hidden />
                  {state.alreadyExists ? "هذا الفيديو موجود في «اكتشف» من قبل" : "أُضيف الفيديو وبدأت المعالجة"}
                </p>
                <p className="text-[15px] leading-7 text-muted-foreground">
                  {state.alreadyExists
                    ? `«${state.title}» أُضيف سابقاً، فلم نُنشئ نسخة مكررة.`
                    : `«${state.title}» قيد التفريغ والترجمة الآن، وتظهر النتائج في صفحة الفيديو تلقائياً. يبقى غير منشور حتى تنشره.`}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button asChild>
                    <Link to={state.adminPath}>افتح الفيديو</Link>
                  </Button>
                  <Button asChild variant="outline">
                    <Link to="/admin/videos">كل الفيديوهات</Link>
                  </Button>
                </div>
              </div>
            )}

            {state.name === "failed" && (
              <div className="space-y-3 rounded-3xl bg-card p-5" role="alert">
                <p className="flex items-center gap-2 font-semibold">
                  <X className="h-5 w-5 shrink-0 text-destructive" aria-hidden /> تعذّرت إضافة الفيديو
                </p>
                <p className="text-[15px] leading-7 text-muted-foreground" dir="auto">{state.message}</p>
                <Button variant="outline" onClick={onLink} disabled={!link.trim()}>
                  أعِد المحاولة
                </Button>
              </div>
            )}

            {state.name === "needs-admin" && (
              <p role="alert" className="text-[15px] leading-7">
                يتولى فريق المحتوى إضافة فيديوهات تيك توك ويوتيوب. تصفّح ما أُضيف منها في{" "}
                <Link to="/discover" className="underline underline-offset-4">اكتشف</Link>.
              </p>
            )}

            {state.name === "rejected" && (
              <p role="alert" className="text-[15px] leading-7 text-destructive">
                لا يبدو هذا رابطاً يمكننا فتحه. جرّب رابط تيك توك أو يوتيوب أو منشوراً على X.
              </p>
            )}
          </div>
        </section>

        <div className="space-y-8">
          <section aria-labelledby="add-text">
            <h2 id="add-text" className="border-b border-foreground/70 pb-1.5 font-sans text-lg font-semibold leading-7">
              الصق نصاً إنجليزياً
            </h2>
            <Textarea
              dir="ltr"
              lang="en"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Hey, long time no see!"
              aria-label="النص الإنجليزي"
              maxLength={4000}
              className="mt-3 min-h-28 font-english text-base"
            />
            <Button
              variant="outline"
              className="mt-2 w-full"
              disabled={!text.trim()}
              onClick={() => navigate("/translate", { state: { askQuery: text.trim() } })}
            >
              اشرحه جملةً جملة
            </Button>
          </section>

          <div className="border-t border-border">
            <WordRow to="/tutor-upload" title="درس مع معلّمي" subtitle="ارفع تسجيل الدرس وحوّله إلى بطاقات." word="Lesson" />
          </div>
        </div>
      </div>
    </AppShell>
  );
};

export default Add;
