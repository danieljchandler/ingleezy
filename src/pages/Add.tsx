import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AlertTriangle, CheckCircle2, GraduationCap, Languages, Link2, Loader2, Plus } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { PageCorner } from "@/components/shell/PageCorner";
import { InfoHint } from "@/components/InfoHint";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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
  const [state, setState] = useState<LinkState>({ name: "idle" });
  const [searchParams, setSearchParams] = useSearchParams();
  const [shared, setShared] = useState(false);

  // A link shared from the phone's share menu (manifest share_target) arrives
  // as ?url= / ?text= / ?title=. Put it in the field and drop the query, so a
  // reload doesn't refill it. Nothing runs until the user taps Add.
  useEffect(() => {
    if (!searchParams.has("url") && !searchParams.has("text") && !searchParams.has("title")) return;
    const sharedLink = sharedLinkFromParams(searchParams);
    if (sharedLink) {
      setLink(sharedLink);
      setShared(true);
      setState({ name: "idle" });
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
    <AppShell>
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="w-11" />
          <h1 className="flex items-center gap-2 text-xl font-bold">
            <Plus className="h-5 w-5 text-primary" />
            أضِف
            <InfoHint title={PAGE_HINT.title} body={PAGE_HINT.body} />
          </h1>
          <PageCorner />
        </div>
        <p className="text-center text-sm text-muted-foreground">ماذا لديك؟</p>

        <Card>
          <CardContent className="space-y-3 p-4">
            <div className="flex items-center gap-2 font-medium">
              <Link2 className="h-4 w-4 text-primary" /> الصق رابطاً
            </div>
            <form
              className="flex gap-2"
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
                placeholder="رابط تيك توك أو يوتيوب أو منشور على X"
                aria-label="الرابط"
                inputMode="url"
                disabled={working}
              />
              <Button type="submit" disabled={!link.trim() || working || rolesLoading}>
                {working ? <Loader2 className="h-4 w-4 animate-spin" aria-label="جارٍ الإضافة" /> : "أضِف"}
              </Button>
            </form>

            {shared && state.name === "idle" && (
              <p className="text-sm text-muted-foreground" role="status">
                وصل الرابط الذي شاركته. اضغط «أضِف» للمتابعة.
              </p>
            )}

            {working && (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> ننشئ الفيديو ونبدأ استخراج الصوت وتفريغه…
              </p>
            )}

            {state.name === "done" && (
              <div className="space-y-3 rounded-xl border border-primary/40 p-3" role="status">
                <p className="flex items-center gap-2 font-semibold">
                  <CheckCircle2 className="h-5 w-5 text-primary" />
                  {state.alreadyExists ? "هذا الفيديو موجود في «اكتشف» من قبل" : "أُضيف الفيديو وبدأت المعالجة"}
                </p>
                <p className="text-sm text-muted-foreground">
                  {state.alreadyExists
                    ? `«${state.title}» أُضيف سابقاً، فلم نُنشئ نسخة مكررة.`
                    : `«${state.title}» قيد التفريغ والترجمة الآن، وتظهر النتائج في صفحة الفيديو تلقائياً. يبقى غير منشور حتى تنشره.`}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button asChild size="sm">
                    <Link to={state.adminPath}>افتح الفيديو</Link>
                  </Button>
                  <Button asChild size="sm" variant="outline">
                    <Link to="/admin/videos">كل الفيديوهات</Link>
                  </Button>
                </div>
              </div>
            )}

            {state.name === "failed" && (
              <div className="space-y-2 rounded-xl border border-destructive/40 p-3" role="alert">
                <p className="flex items-center gap-2 font-semibold">
                  <AlertTriangle className="h-5 w-5 text-destructive" /> تعذّرت إضافة الفيديو
                </p>
                <p className="text-sm text-muted-foreground" dir="auto">{state.message}</p>
                <Button size="sm" variant="outline" onClick={onLink} disabled={!link.trim()}>
                  أعِد المحاولة
                </Button>
              </div>
            )}

            {state.name === "needs-admin" && (
              <p role="alert" className="text-sm text-muted-foreground">
                يتولى فريق المحتوى إضافة فيديوهات تيك توك ويوتيوب. تصفّح ما أُضيف منها في{" "}
                <Link to="/discover" className="underline">اكتشف</Link>.
              </p>
            )}

            {state.name === "rejected" && (
              <p role="alert" className="text-sm text-destructive">
                لا يبدو هذا رابطاً يمكننا فتحه. جرّب رابط تيك توك أو يوتيوب أو منشوراً على X.
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <Link to="/tutor-upload" className="flex items-center gap-3">
              <GraduationCap className="h-5 w-5 shrink-0 text-primary" />
              <span>
                <span className="block font-medium">درس مع معلّمي</span>
                <span className="block text-sm text-muted-foreground">ارفع تسجيل الدرس وحوّله إلى بطاقات.</span>
              </span>
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <Link to="/translate" className="flex items-center gap-3">
              <Languages className="h-5 w-5 shrink-0 text-primary" />
              <span>
                <span className="block font-medium">نص إنجليزي</span>
                <span className="block text-sm text-muted-foreground">الصقه في «ترجم واحفظ» لتحليله جملةً جملة.</span>
              </span>
            </Link>
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
};

export default Add;
