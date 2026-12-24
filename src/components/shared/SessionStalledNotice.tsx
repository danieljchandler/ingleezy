import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { forgetStoredSession, useAuth } from "@/hooks/useAuth";

/**
 * The way out when checking the sign-in does not finish.
 *
 * Every page waits for that check, so when a token refresh never answered the
 * app stayed on the loading mark for good. This is mounted once, over whatever
 * page is waiting, and leaves by itself when the answer arrives. Nobody is
 * signed out by it: that happens only if they choose to sign in again.
 */
export function SessionStalledNotice() {
  const { stalled } = useAuth();
  if (!stalled) return null;

  return (
    <div className="fixed inset-x-0 bottom-28 z-50 px-4 lg:bottom-10">
      <div role="alert" className="mx-auto max-w-md rounded-3xl border border-border bg-card p-5 text-foreground shadow-card">
        <h2 className="font-sans text-lg font-semibold leading-7">ما زلنا نتحقق من دخولك</h2>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">
          الاتصال بطيء أو الخادم لا يجيب. كلماتك وتقدّمك محفوظة.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button className="min-h-11 flex-1 gap-2" onClick={() => window.location.reload()}>
            <RefreshCw className="h-4 w-4" aria-hidden />
            حاول مرة أخرى
          </Button>
          <Button
            variant="outline"
            className="min-h-11 flex-1"
            onClick={() => {
              forgetStoredSession();
              window.location.assign("/auth");
            }}
          >
            سجّل الدخول من جديد
          </Button>
        </div>
      </div>
    </div>
  );
}
