import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Loader2, Mail, Trash2 } from "lucide-react";
import { AdminLoadFailed } from "@/components/admin/AdminLoadFailed";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { inviteUrl } from "@/lib/joinLink";

/** The invitation, in the learner's language: it is read by them, not by the admin. */
export function inviteMessage(code: string): string {
  return `أهلاً! هذه دعوتك إلى Ingleezy. افتح الرابط لتنشئ حسابك:\n${inviteUrl(code)}\n\nالدعوة لشخص واحد، وتنتهي بعد 30 يوماً.`;
}

const mailto = (email: string, code: string) =>
  `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent("دعوتك إلى Ingleezy")}&body=${encodeURIComponent(inviteMessage(code))}`;

/**
 * People who asked for a code on the sign-up form. Making one is a press; the
 * app has no email service of its own, so the admin sends it from their own
 * mail or pastes the message into WhatsApp. A request leaves the list by itself
 * when its code is used.
 */
export function InviteRequests() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["invite-requests"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("invite_requests")
        .select("id, email, created_at, invited_at, referral_code, invite_codes(code, expires_at)")
        .order("created_at", { ascending: true })
        .limit(200);
      if (error) throw error;
      return data;
    },
  });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["invite-requests"] });
    void queryClient.invalidateQueries({ queryKey: ["invite-codes"] });
  };
  const failed = (title: string) => (e: Error) => toast({ title, description: e.message, variant: "destructive" });

  const invite = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc("invite_requester", { _request_id: id });
      if (error) throw error;
    },
    onSuccess: refresh,
    onError: failed("Could not make a code"),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("invite_requests").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: refresh,
    onError: failed("Could not remove the request"),
  });

  const copy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(inviteMessage(code));
      toast({ title: "Invitation copied" });
    } catch {
      toast({ title: "Copy failed", variant: "destructive" });
    }
  };

  return (
    <section aria-labelledby="invite-requests">
      <h2 id="invite-requests" className="mb-3 text-lg font-semibold">Asked for an invite</h2>
      {isLoading ? (
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="Loading requests" />
      ) : isError && !data ? (
        <AdminLoadFailed what="the requests" error={error} onRetry={() => void refetch()} />
      ) : !data?.length ? (
        <p className="text-sm text-muted-foreground">Nobody is waiting.</p>
      ) : (
        <ul className="space-y-2">
          {data.map((request) => {
            const code = request.invite_codes;
            const live = code && (!code.expires_at || new Date(code.expires_at) > new Date()) ? code.code : null;
            return (
              <li key={request.id}>
                <Card>
                  <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="break-all font-semibold">{request.email}</p>
                      <p className="text-xs text-muted-foreground">
                        Asked {new Date(request.created_at).toLocaleDateString("en-GB")}
                        {request.referral_code && ` · sent by a friend (${request.referral_code})`}
                        {live && ` · code ${live}`}
                        {code && !live && " · code expired"}
                      </p>
                    </div>
                    <div className="flex gap-1">
                      {live ? (
                        <>
                          <Button asChild size="sm">
                            <a href={mailto(request.email, live)}><Mail className="me-1.5 h-4 w-4" />Email it</a>
                          </Button>
                          <Button size="icon" variant="ghost" aria-label={`Copy invitation for ${request.email}`} onClick={() => void copy(live)}>
                            <Copy className="h-4 w-4" />
                          </Button>
                        </>
                      ) : (
                        <Button size="sm" disabled={invite.isPending} onClick={() => invite.mutate(request.id)}>
                          Make a code
                        </Button>
                      )}
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`Remove request from ${request.email}`}
                        disabled={remove.isPending}
                        onClick={() => remove.mutate(request.id)}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
