import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { PageCorner } from "@/components/shell/PageCorner";
import { LoadingPanel } from "@/components/loading/LoadingPanel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { Loader2 } from "lucide-react";

const ResetPassword = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [isReady, setIsReady] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** The link itself is no good, so there is no form to show. */
  const [linkFailed, setLinkFailed] = useState(false);

  useEffect(() => {
    // Supabase delivers recovery via PKCE (?code=) or hash (#type=recovery).
    // The auth client exchanges it by itself; we only need the session it makes.
    let gone = false;
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" || (event === "SIGNED_IN" && session)) setIsReady(true);
    });
    const hasSession = async () => {
      try {
        return Boolean((await supabase.auth.getSession()).data.session);
      } catch {
        return false;
      }
    };
    let timer: ReturnType<typeof setTimeout>;
    void hasSession().then((found) => {
      if (gone) return;
      if (found) return setIsReady(true);
      // Give the client a moment to exchange the code in the URL.
      timer = setTimeout(async () => {
        const late = await hasSession();
        if (gone) return;
        if (late) setIsReady(true);
        else setLinkFailed(true);
      }, 1500);
    });
    return () => {
      gone = true;
      clearTimeout(timer);
      data.subscription.unsubscribe();
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 6) {
      setError("يجب ألا تقل كلمة المرور عن 6 أحرف");
      return;
    }
    if (password !== confirm) {
      setError("كلمتا المرور غير متطابقتين");
      return;
    }
    setError(null);
    setIsSubmitting(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        toast({
          title: "تعذّر تغيير كلمة المرور",
          description: "حاول من جديد، أو اطلب رابطاً آخر.",
          variant: "destructive",
        });
        return;
      }
      toast({
        title: "تغيّرت كلمة المرور",
        description: "سجّلت الدخول بكلمة المرور الجديدة.",
      });
      navigate("/");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-md">
        <PageCorner className="mb-5" />
        <PageHeader title="عيّن كلمة مرور جديدة" word="Password" />
        {isReady ? (
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="password">كلمة المرور الجديدة</Label>
              <Input
                id="password"
                type="password"
                dir="ltr"
                autoComplete="new-password"
                className="h-12 text-base"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={isSubmitting}
                aria-describedby="password-rule"
                autoFocus
              />
              <p id="password-rule" className="text-[13px] leading-5 text-muted-foreground">6 أحرف على الأقل</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirm">أكّد كلمة المرور</Label>
              <Input
                id="confirm"
                type="password"
                dir="ltr"
                autoComplete="new-password"
                className="h-12 text-base"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                disabled={isSubmitting}
              />
            </div>
            {error && <p role="alert" className="text-sm leading-6 text-destructive">{error}</p>}
            <Button type="submit" className="h-12 w-full text-base" disabled={isSubmitting}>
              {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" aria-label="جارٍ الحفظ" /> : "غيّر كلمة المرور"}
            </Button>
          </form>
        ) : linkFailed ? (
          <div className="space-y-5">
            <p role="alert" className="text-[17px] leading-8">رابط إعادة التعيين غير صالح أو انتهت صلاحيته. اطلب رابطاً جديداً.</p>
            <Button onClick={() => navigate("/auth")} className="h-12 w-full text-base">
              العودة إلى تسجيل الدخول
            </Button>
          </div>
        ) : (
          <LoadingPanel variant="inline" />
        )}
      </div>
    </AppShell>
  );
};

export default ResetPassword;
