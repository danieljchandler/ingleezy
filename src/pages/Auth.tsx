import { useState, useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/design-system";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageCorner } from "@/components/shell/PageCorner";
import { AppShell } from "@/components/layout/AppShell";
import { IngleezyLogo } from "@/components/brand/IngleezyLogo";
import { IngleezyLoading } from "@/components/brand/IngleezyMark";
import { Loader2, Mail, Lock, UserPlus, LogIn, Ticket } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useGoogleSignIn } from "@/hooks/useGoogleSignIn";
import { readJoinParams, readReferral, rememberReferral } from "@/lib/joinLink";
import { savePendingInvite } from "@/lib/pendingInvite";

// Lightweight inline validators — dropping `zod` here saves ~12 kB gz on the Auth chunk.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const validateAuthInput = (
  email: string,
  password: string,
  inviteCode: string,
  isSignup: boolean,
) => {
  const errors: { email?: string; password?: string; inviteCode?: string } = {};
  if (!EMAIL_RE.test(email.trim())) errors.email = "أدخل بريداً إلكترونياً صحيحاً";
  if (password.length < 6) errors.password = "يجب ألا تقل كلمة المرور عن 6 أحرف";
  if (isSignup && inviteCode.trim().length < 4) errors.inviteCode = "رمز الدعوة مطلوب";
  return errors;
};

/**
 * What a sign-in or sign-up failure says. Supabase's own English text is for
 * the console; a message we recognise is translated, the rest get a plain line.
 */
const friendlyAuthError = (error: unknown, fallback: string): string => {
  const raw = (error as { message?: string } | null)?.message ?? String(error ?? "");
  if (raw) console.warn("[auth]", error);
  if (/invalid login credentials/i.test(raw)) return "البريد الإلكتروني أو كلمة المرور غير صحيحة. حاول من جديد.";
  if (/email not confirmed/i.test(raw)) return "أكّد بريدك أولاً: افتح الرابط الذي أرسلناه إليك، ثم سجّل الدخول.";
  if (/already registered/i.test(raw)) return "هذا البريد مسجّل من قبل. جرّب تسجيل الدخول.";
  if (/rate limit|too many|only request this after/i.test(raw)) return "محاولات كثيرة. انتظر دقيقة وحاول من جديد.";
  if (/password should be|weak password/i.test(raw)) return "اختر كلمة مرور أطول وأصعب تخميناً.";
  if (/failed to fetch|network|load failed/i.test(raw)) return "تعذّر الوصول إلى الخادم. تأكد من اتصالك وحاول من جديد.";
  return fallback;
};

const Auth = () => {
  const navigate = useNavigate();
  const location = useLocation();
  // Where the user was headed before being bounced to /auth (set by ProtectedRoute).
  // The query string comes too: a link shared to the app arrives as /add?url=…,
  // and dropping it at the login bounce would lose what was shared.
  const from = (location.state as { from?: { pathname?: string; search?: string } } | null)?.from;
  const redirectTo = from?.pathname ? `${from.pathname}${from.search ?? ""}` : undefined;
  const { toast } = useToast();
  const { signIn, signUp, isAuthenticated, loading } = useAuth();
  const googleSignIn = useGoogleSignIn();
  // A join link opens the form it is for, with the code it carries filled in.
  const [join] = useState(() => readJoinParams(location.search));
  const [isLogin, setIsLogin] = useState(!join.signup);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [inviteCode, setInviteCode] = useState(join.invite);
  const [asked, setAsked] = useState<"idle" | "sending" | "sent">("idle");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string; inviteCode?: string }>({});
  // The address a confirmation link went to. While set, a panel that stays
  // takes the form's place, so nobody presses sign up a second time.
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [resend, setResend] = useState<"idle" | "sending" | "sent" | "failed">("idle");

  useEffect(() => rememberReferral(location.search), [location.search]);

  useEffect(() => {
    if (isAuthenticated && !loading) {
      // Check if onboarding is completed
      const checkOnboarding = async () => {
        const { data } = await supabase
          .from('profiles' as any)
          .select('onboarding_completed')
          .eq('user_id', (await supabase.auth.getUser()).data.user?.id)
          .maybeSingle();
        if (data && !(data as any).onboarding_completed) {
          navigate('/onboarding');
        } else {
          navigate(redirectTo && redirectTo !== '/auth' ? redirectTo : '/');
        }
      };
      checkOnboarding();
    }
  }, [isAuthenticated, loading, navigate, redirectTo]);

  const validateForm = () => {
    const newErrors = validateAuthInput(email, password, inviteCode, !isLogin);
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  /** No code: leave the address, and an admin sends one (admin → invite codes). */
  const askForInvite = async () => {
    if (!EMAIL_RE.test(email.trim())) {
      setErrors({ email: "اكتب بريدك هنا أولاً لنرسل إليه الرمز" });
      document.getElementById("email")?.focus();
      return;
    }
    setErrors({});
    setAsked("sending");
    const { error } = await supabase.rpc("request_invite", {
      _email: email.trim(),
      _referral_code: readReferral() ?? undefined,
    });
    if (error) {
      setAsked("idle");
      toast({
        title: "تعذّر إرسال طلبك",
        description: friendlyAuthError(error, "حاول من جديد بعد لحظات."),
        variant: "destructive",
      });
      return;
    }
    setAsked("sent");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validateForm()) return;

    setIsSubmitting(true);

    try {
      if (isLogin) {
        const { error } = await signIn(email, password);
        if (error) {
          toast({
            title: "فشل تسجيل الدخول",
            description: friendlyAuthError(error, "تعذّر تسجيل دخولك. حاول من جديد."),
            variant: "destructive",
          });
        } else {
          toast({
            title: "أهلاً بعودتك",
            description: "جاهز لمواصلة التعلم؟",
          });
        }
      } else {
        // Pre-validate invite code before creating the account so we don't leave
        // orphan users behind when a code is bad/expired/used up.
        const trimmedCode = inviteCode.trim().toUpperCase();
        const { data: codeOk, error: verifyError } = await supabase.rpc(
          "verify_invite_code",
          { _code: trimmedCode },
        );
        if (verifyError) {
          toast({
            title: "تعذّر التحقق من رمز الدعوة",
            description: friendlyAuthError(verifyError, "حاول من جديد بعد لحظات."),
            variant: "destructive",
          });
          return;
        }
        if (!codeOk) {
          // Said once, under the field it is about.
          setErrors((prev) => ({ ...prev, inviteCode: "رمز غير صالح أو منتهٍ أو مستنفد. تأكد منه أو اطلب رمزاً جديداً." }));
          return;
        }

        const { error, hasSession, alreadyRegistered } = await signUp(email, password);
        if (error || alreadyRegistered) {
          toast({
            title: "فشل إنشاء الحساب",
            description: alreadyRegistered
              ? "هذا البريد مسجّل من قبل. جرّب تسجيل الدخول."
              : friendlyAuthError(error, "تعذّر إنشاء حسابك. حاول من جديد."),
            variant: "destructive",
          });
          return;
        }

        // The address has to be confirmed first. Redeeming needs a signed-in
        // caller, so the code waits for the first visit (pendingInvite.ts).
        if (!hasSession) {
          savePendingInvite(email, trimmedCode);
          setSentTo(email.trim());
          setResend("idle");
          setPassword("");
          return;
        }

        // Best-effort redemption. If it races (someone else used the last seat
        // between verify and redeem) we surface that and sign the user out.
        const { error: redeemError } = await supabase.rpc(
          "redeem_invite_code",
          { _code: trimmedCode },
        );
        if (redeemError) {
          await supabase.auth.signOut();
          toast({
            title: "تعذّر استخدام رمز الدعوة",
            description: "حاول برمز آخر.",
            variant: "destructive",
          });
          return;
        }

        toast({
          title: "تم إنشاء الحساب",
          description: "كل شيء جاهز لتبدأ التعلم.",
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading) {
    return (
      <AppShell>
        <IngleezyLoading className="py-24" />
      </AppShell>
    );
  }

  return (
    <AppShell>
      {/* Header */}
      <div className="mb-8">
        <PageCorner />
      </div>

      {/* Main Content - centered with generous spacing */}
      <div className="max-w-sm mx-auto">
        {/* Logo and Title */}
        <div className="text-center mb-10">
          <IngleezyLogo className="mx-auto mb-5 text-3xl" />
          <h1 className="text-[28px] font-normal leading-[42px] text-foreground mb-2">
            {isLogin ? "أهلاً بعودتك" : "انضم إلى إنجليزي"}
          </h1>
          <p className="text-muted-foreground">
            {isLogin
              ? "سجّل الدخول لمواصلة رحلة تعلمك"
              : "أنشئ حساباً لتتبع تقدمك"}
          </p>
        </div>

        {sentTo && (
          <div role="status" className="space-y-4 rounded-3xl bg-card p-6 text-center">
            <Mail className="mx-auto h-10 w-10" aria-hidden />
            <div className="space-y-1.5">
              <h2 className="font-sans text-lg font-semibold leading-7">تفقّد بريدك</h2>
              <p className="text-sm leading-6 text-muted-foreground">
                أرسلنا رابطاً إلى بريدك. افتحه لتكمل إنشاء حسابك.
              </p>
              <p dir="ltr" className="break-all text-sm font-semibold">{sentTo}</p>
            </div>
            <Button
              type="button"
              variant="outline"
              className="w-full"
              disabled={resend === "sending" || resend === "sent"}
              onClick={async () => {
                setResend("sending");
                const { error } = await supabase.auth.resend({
                  type: "signup",
                  email: sentTo,
                  options: { emailRedirectTo: `${window.location.origin}/` },
                });
                if (error) console.warn("[auth] resend", error);
                setResend(error ? "failed" : "sent");
              }}
            >
              {resend === "sending" ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-label="جارٍ الإرسال" />
              ) : resend === "sent" ? (
                "أرسلناه مرة أخرى"
              ) : (
                "أعد إرسال الرابط"
              )}
            </Button>
            {resend === "failed" && (
              <p role="alert" className="text-sm text-destructive">تعذّر إرساله مرة أخرى. انتظر دقيقة وحاول من جديد.</p>
            )}
            <p className="text-xs text-muted-foreground">لم يصلك شيء؟ ابحث في الرسائل غير المرغوبة.</p>
            <button
              type="button"
              onClick={() => {
                setSentTo(null);
                setEmail("");
              }}
              className="min-h-11 text-sm font-semibold underline underline-offset-4"
            >
              استخدم بريداً آخر
            </button>
          </div>
        )}

        {/* Form Card */}
        <div className={sentTo ? "hidden" : "rounded-3xl bg-card p-6"}>
          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Email */}
            <div className="space-y-2">
              <Label htmlFor="email" className="text-sm font-medium flex items-center gap-2">
                <Mail className="h-4 w-4 text-muted-foreground" />
                البريد الإلكتروني
              </Label>
              <Input
                id="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setAsked("idle");
                }}
                placeholder="your@email.com"
                disabled={isSubmitting}
              />
              {errors.email && (
                <p className="text-destructive text-sm">{errors.email}</p>
              )}
            </div>

            {/* Password */}
            <div className="space-y-2">
              <Label htmlFor="password" className="text-sm font-medium flex items-center gap-2">
                <Lock className="h-4 w-4 text-muted-foreground" />
                كلمة المرور
              </Label>
              <Input
                id="password"
                type="password"
                autoComplete={isLogin ? "current-password" : "new-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                disabled={isSubmitting}
              />
              {errors.password && (
                <p className="text-destructive text-sm">{errors.password}</p>
              )}
              {isLogin && (
                <div className="text-end">
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={async () => {
                      if (!EMAIL_RE.test(email.trim())) {
                        setErrors((prev) => ({ ...prev, email: "أدخل بريدك الإلكتروني أعلاه أولاً" }));
                        return;
                      }
                      setIsSubmitting(true);
                      try {
                        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
                          redirectTo: `${window.location.origin}/reset-password`,
                        });
                        if (error) {
                          toast({
                            title: "تعذّر إرسال رابط إعادة التعيين",
                            description: friendlyAuthError(error, "حاول من جديد بعد لحظات."),
                            variant: "destructive",
                          });
                        } else {
                          toast({
                            title: "تفقد بريدك الوارد",
                            description: "أرسلنا لك رابطاً لإعادة تعيين كلمة المرور.",
                          });
                        }
                      } finally {
                        setIsSubmitting(false);
                      }
                    }}
                    className="inline-flex coarse:min-h-11 items-center text-xs text-muted-foreground hover:text-primary transition-colors"
                  >
                    نسيت كلمة المرور؟
                  </button>
                </div>
              )}
            </div>

            {/* Invite code (signup only) */}
            {!isLogin && (
              <div className="space-y-2">
                <Label htmlFor="inviteCode" className="text-sm font-medium flex items-center gap-2">
                  <Ticket className="h-4 w-4 text-muted-foreground" />
                  رمز الدعوة التجريبي
                </Label>
                <Input
                  id="inviteCode"
                  type="text"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                  placeholder="مثلاً: INGLEEZY-XXXX"
                  className="font-mono tracking-wider"
                  autoComplete="off"
                  autoCapitalize="characters"
                  autoCorrect="off"
                  disabled={isSubmitting}
                />
                {errors.inviteCode && (
                  <p className="text-destructive text-sm">{errors.inviteCode}</p>
                )}
                {asked === "sent" ? (
                  <p role="status" className="text-[13px] leading-6">
                    سجّلنا طلبك. نرسل الرمز إلى بريدك عندما يتوفر مكان.
                  </p>
                ) : (
                  <div className="flex flex-wrap items-center gap-x-1.5 text-[13px] leading-6 text-muted-foreground">
                    <span>إنجليزي في مرحلة تجريبية مغلقة. لا تملك رمزاً؟</span>
                    <button
                      type="button"
                      disabled={asked === "sending" || isSubmitting}
                      onClick={() => void askForInvite()}
                      className="inline-flex items-center font-semibold text-foreground underline underline-offset-4 coarse:min-h-11"
                    >
                      اطلب دعوة
                    </button>
                  </div>
                )}
              </div>
            )}


            {/* Submit Button */}
            <Button
              type="submit"
              className="w-full"
              disabled={isSubmitting}
            >
              {isSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : isLogin ? (
                <>
                  <LogIn className="h-4 w-4 me-2" />
                  تسجيل الدخول
                </>
              ) : (
                <>
                  <UserPlus className="h-4 w-4 me-2" />
                  إنشاء حساب
                </>
              )}
            </Button>
          </form>

          {googleSignIn && (
            <>
            {/* Divider */}
            <div className="relative my-5">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t border-border" />
              </div>
              <div className="relative flex justify-center text-xs">
                <span className="bg-card px-2 text-muted-foreground">أو تابع باستخدام</span>
              </div>
            </div>

            {/* Google Sign In */}
            <Button
              type="button"
              variant="outline"
              className="w-full"
              disabled={isSubmitting}
              onClick={async () => {
                setIsSubmitting(true);
                try {
                  // Standalone Supabase OAuth (the old Lovable broker only works on
                  // Lovable hosting). The site URL must be in Supabase Auth's
                  // redirect allow-list.
                  const { error } = await supabase.auth.signInWithOAuth({
                    provider: "google",
                    options: { redirectTo: window.location.origin },
                  });
                  if (error) {
                    toast({
                      title: "فشل تسجيل الدخول عبر Google",
                      description: friendlyAuthError(error, "حاول من جديد، أو استخدم بريدك وكلمة المرور."),
                      variant: "destructive",
                    });
                  }
                } finally {
                  setIsSubmitting(false);
                }
              }}
            >
              <svg className="h-4 w-4 me-2" viewBox="0 0 24 24">
                <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 01-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/>
                <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
              </svg>
              المتابعة عبر Google
            </Button>
            </>
          )}

          <div className="mt-5 text-center">
            <button
              type="button"
              onClick={() => {
                setIsLogin(!isLogin);
                setErrors({});
              }}
              className="coarse:min-h-11 text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              {isLogin ? (
                <>
                  جديد هنا؟{" "}
                  <span className="font-medium text-primary">أنشئ حساباً</span>
                </>
              ) : (
                <>
                  لديك حساب بالفعل؟{" "}
                  <span className="font-medium text-primary">سجّل الدخول</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </AppShell>
  );
};

export default Auth;
