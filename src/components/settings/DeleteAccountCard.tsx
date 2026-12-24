import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { forgetStoredSession, useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { describeInvokeFailure } from "@/lib/invokeError";

/** Where the Privacy page tells learners to send any data request. */
export const PRIVACY_EMAIL = "hello@ingleezy.app";

/** What the learner types: the Arabic word, or the English one the English chrome asks for. */
const CONFIRM_WORDS = ["حذف", "DELETE"];

/** The function's stable error keys, in the learner's words. */
const FAILURES: Record<string, string> = {
  staff_account: "هذا الحساب يدير محتوى مشتركاً، فلا يُحذف من هنا. راسلنا لنحذفه لك. لم يُحذف شيء.",
  billing_unavailable: "تعذّر التحقق من اشتراكك، فلم نحذف شيئاً. حاول بعد لحظات أو راسلنا.",
  billing_cancel_failed: "تعذّر إلغاء اشتراكك، فلم نحذف حسابك. حاول بعد لحظات أو راسلنا.",
  delete_failed: "لم يكتمل الحذف، وحسابك ما زال موجوداً. حاول مرة أخرى أو راسلنا.",
};

/** A deletion request by email, with the account named so support can find it. */
export function deletionRequestHref(email: string | null | undefined, userId: string): string {
  const body = ["أرجو حذف حسابي في Ingleezy وكل بياناتي.", "", `Account email: ${email ?? "-"}`, `Account ID: ${userId}`].join("\n");
  return `mailto:${PRIVACY_EMAIL}?subject=${encodeURIComponent("Delete my Ingleezy account")}&body=${encodeURIComponent(body)}`;
}

/**
 * "Delete my account", in the app.
 *
 * The `delete-account` function cancels a Stripe subscription first and stops
 * if it cannot, then removes the files, the rows and the user. This only makes
 * sure nobody gets there by accident and says plainly what goes.
 */
export function DeleteAccountCard({
  email,
  userId,
  subscribed,
}: {
  email: string | null | undefined;
  userId: string;
  /** A live paid subscription: the dialog says it is cancelled too. */
  subscribed: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const armed = CONFIRM_WORDS.includes(typed.trim().toUpperCase());

  const setDialogOpen = (next: boolean) => {
    if (deleting) return;
    setOpen(next);
    if (!next) {
      setTyped("");
      setFailure(null);
    }
  };

  const deleteAccount = async () => {
    if (!armed || deleting) return;
    setDeleting(true);
    setFailure(null);
    const { data, error } = await supabase.functions.invoke("delete-account", { body: { confirm: "DELETE" } });
    if (error || !(data as { deleted?: boolean } | null)?.deleted) {
      const { code, message } = await describeInvokeFailure(error, data, FAILURES.delete_failed);
      setFailure((code && FAILURES[code]) || message);
      setDeleting(false);
      return;
    }
    // Leave Settings first: its signed-out redirect goes to /auth, and the
    // learner should land on the home page.
    setOpen(false);
    navigate("/", { replace: true });
    const { error: signOutError } = await signOut();
    // The account is gone, so a session the server would not end must not linger here.
    if (signOutError) forgetStoredSession();
    toast.success("حُذف حسابك");
  };

  return (
    <section className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-4">
      <div className="min-w-0">
        <h3 className="font-sans text-[15px] font-semibold leading-6">حذف الحساب</h3>
        <p className="mt-0.5 text-[13px] leading-5 text-muted-foreground">يُحذف حسابك وكل ما تعلّمته نهائياً.</p>
      </div>
      <Button variant="outline" className="min-h-11" onClick={() => setDialogOpen(true)}>
        احذف حسابي
      </Button>

      <Dialog open={open} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader className="text-start sm:text-start">
            <DialogTitle className="leading-8">أتريد حذف حسابك؟</DialogTitle>
            <DialogDescription className="leading-6">لا يمكن التراجع عن الحذف، ولا نستطيع استعادة شيء بعده.</DialogDescription>
          </DialogHeader>
          <div className="text-sm leading-6">
            <p className="font-semibold">سيُحذف نهائياً:</p>
            <ul className="mt-1 list-disc space-y-0.5 ps-5">
              <li>كلماتك وعباراتك ومواعيد مراجعتها</li>
              <li>مستواك ونقاطك وسلسلتك وشاراتك</li>
              <li>محادثاتك وما يتذكّره المعلّم عنك</li>
              <li>تسجيلاتك وصورك وما رفعته</li>
            </ul>
          </div>
          {subscribed && (
            <p className="rounded-2xl bg-muted p-3 text-sm leading-6">سيُلغى اشتراكك في الوقت نفسه، ولن يُخصم منك شيء بعد ذلك.</p>
          )}
          <div className="space-y-2">
            <Label htmlFor="delete-account-confirm" className="leading-6">اكتب «حذف» للتأكيد</Label>
            <Input
              id="delete-account-confirm"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              disabled={deleting}
              className="h-12"
            />
          </div>
          {failure && <p role="alert" className="text-sm leading-6 text-destructive">{failure}</p>}
          <p className="text-[13px] leading-6 text-muted-foreground">
            هل واجهت مشكلة؟ راسلنا من بريد حسابك:{" "}
            <a dir="ltr" className="font-medium text-foreground underline underline-offset-4" href={deletionRequestHref(email, userId)}>
              {PRIVACY_EMAIL}
            </a>
          </p>
          <DialogFooter className="gap-2 sm:space-x-0">
            <Button variant="outline" className="min-h-11" onClick={() => setDialogOpen(false)} disabled={deleting}>
              أبقِ حسابي
            </Button>
            <Button variant="destructive" className="min-h-11 gap-2" onClick={deleteAccount} disabled={!armed || deleting}>
              {deleting && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden />}
              {deleting ? "جارٍ الحذف" : "احذف حسابي نهائياً"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
