import { useState } from "react";
import { Check, Copy, Gift, Loader2, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { referralUrl } from "@/lib/joinLink";

interface ReferralInfo {
  code: string;
  referrals: { pending: number; converted: number; rewarded: number };
  redeemed: boolean;
  rewards_enabled: boolean;
}

/**
 * The learner's referral card — collapsed by default and fetched only on
 * open, so pages that host it pay nothing until the learner shows intent.
 * Copy adapts to whether rewards are configured server-side
 * (STRIPE_REFERRAL_COUPON): with them it's "give a month, get a month";
 * without, it's a plain invite.
 */
export function ReferralCard() {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [info, setInfo] = useState<ReferralInfo | null>(null);
  const [copied, setCopied] = useState(false);
  const [redeemInput, setRedeemInput] = useState("");
  const [redeeming, setRedeeming] = useState(false);

  const load = async () => {
    setOpen(true);
    if (info || loading) return;
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("referral", {
        body: { action: "get" },
      });
      if (error || !data?.code) throw error ?? new Error("no code");
      setInfo(data as ReferralInfo);
    } catch {
      toast.error("تعذّر جلب رمز الدعوة، حاول بعد قليل.");
      setOpen(false);
    } finally {
      setLoading(false);
    }
  };

  const copy = async () => {
    if (!info) return;
    try {
      await navigator.clipboard.writeText(shareText(info));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("لم ينجح النسخ، اضغط مطوّلاً على الرمز.");
    }
  };

  const share = async () => {
    if (!info) return;
    const text = shareText(info);
    if (navigator.share) {
      try {
        await navigator.share({ text });
      } catch {
        /* learner dismissed the sheet */
      }
    } else {
      void copy();
    }
  };

  const shareText = (i: ReferralInfo) =>
    i.rewards_enabled
      ? `أتعلم الإنجليزية على Ingleezy — انضم عبر رمزي ${i.code} واحصل على شهرك الأول مجاناً: ${referralUrl(i.code)}`
      : `أتعلم الإنجليزية على Ingleezy — انضم إليّ عبر رمزي ${i.code}: ${referralUrl(i.code)}`;

  const redeem = async () => {
    const code = redeemInput.trim();
    if (!code) return;
    setRedeeming(true);
    try {
      const { data, error } = await supabase.functions.invoke("referral", {
        body: { action: "redeem", code },
      });
      if (error || data?.error) {
        const message =
          (data as { message?: string } | null)?.message ??
          "تعذّر تفعيل هذا الرمز.";
        toast.error(message);
        return;
      }
      toast.success(
        info?.rewards_enabled
          ? "قُبل الرمز، وسيُطبّق خصم الشهر الأول عند الدفع."
          : "قُبل الرمز!",
      );
      setInfo((prev) => (prev ? { ...prev, redeemed: true } : prev));
      setRedeemInput("");
    } finally {
      setRedeeming(false);
    }
  };

  if (!open) {
    return (
      <Button variant="outline" className="min-h-11 w-full gap-2 lg:w-auto" onClick={load}>
        <Gift className="h-4 w-4" />
        ادعُ أصدقاءك
      </Button>
    );
  }

  return (
    <div className="max-w-xl space-y-3 rounded-3xl bg-card p-5">
      <p className="font-semibold leading-7">{info?.rewards_enabled ? "اهدِ شهراً واكسب شهراً" : "ادعُ أصدقاءك"}</p>

      {loading || !info ? (
        <div className="flex justify-center py-4">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <>
          <p className="text-sm leading-6 text-muted-foreground">
            {info.rewards_enabled
              ? "من ينضم برمزك يحصل على شهره الأول مجاناً، وعندما يشترك يُضاف إلى حسابك رصيد شهر."
              : "شارك رمزك مع أصدقائك الذين يتعلّمون الإنجليزية."}
          </p>

          <div className="flex items-center gap-2">
            <code dir="ltr" data-no-translate className="flex min-h-11 flex-1 items-center justify-center rounded-xl bg-muted px-3 font-mono text-lg">
              {info.code}
            </code>
            <Button size="icon" variant="outline" className="h-11 w-11" onClick={copy} aria-label="انسخ الدعوة">
              {copied ? <Check className="h-4 w-4 text-success" /> : <Copy className="h-4 w-4" />}
            </Button>
            <Button size="icon" variant="outline" className="h-11 w-11" onClick={share} aria-label="شارك الدعوة">
              <Share2 className="h-4 w-4" />
            </Button>
          </div>

          <p className="text-[13px] leading-5 text-muted-foreground">
            {`انضم ${info.referrals.pending + info.referrals.converted + info.referrals.rewarded}، واشترك ${info.referrals.converted + info.referrals.rewarded}`}
          </p>

          {!info.redeemed && (
            <div className="flex items-center gap-2 border-t border-border pt-3">
              <Input
                placeholder="لديك رمز دعوة؟ اكتبه هنا"
                value={redeemInput}
                onChange={(e) => setRedeemInput(e.target.value)}
                dir="ltr"
                className="h-11 text-start text-base rtl:placeholder:text-right"
                aria-label="رمز الدعوة"
              />
              <Button className="min-h-11" onClick={redeem} disabled={redeeming || !redeemInput.trim()}>
                {redeeming ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "فعّل"}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
