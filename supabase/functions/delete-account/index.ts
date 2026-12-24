/**
 * delete-account: a learner deletes their own account from Settings.
 *
 * POST { confirm: "DELETE" } with the learner's session. In order, stopping at
 * the first step that fails:
 *
 *   1. Who: the caller's token, checked with Auth. The id comes from the token
 *      and from nowhere else.
 *   2. Staff accounts are refused, and so is anyone who approved curriculum
 *      content: `curriculum_chat_approvals.approved_by` blocks the delete, and
 *      finding that out at the last step would leave a half-emptied account.
 *   3. Billing: every subscription this account bought that can still charge
 *      is cancelled, and one that does not say who bought it stops here. If
 *      Stripe cannot be asked or a cancellation fails, nothing is deleted. An
 *      account deleted while its subscription keeps charging is the outcome
 *      this order exists to prevent.
 *   4. Files under the learner's own folders (`./storage.ts`).
 *   5. Rows no foreign key takes: usage counters, model and feature logs, the
 *      recordings they gave, and their id on training rows they corrected.
 *   6. `auth.admin.deleteUser`, whose foreign keys take every other row
 *      (20261224100200_account_deletion_cascade.sql).
 *
 * `error` is a stable key the app words in the learner's language; `message`
 * is for whoever reads a log. Logs carry a hash, never the id or the email.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2?deps=@supabase/storage-js@2.10.4";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { getCorsHeaders } from "../_shared/cors.ts";
import { resolveStripeCustomerId } from "../_shared/stripeCustomer.ts";
import { removeLearnerFiles } from "./storage.ts";

/** Roles whose holders are removed by an admin, not from Settings. */
const STAFF_ROLES = ["admin", "content_reviewer", "recorder"];

/** Subscription statuses that can still produce a charge. */
const BILLABLE_STATUSES = new Set(["active", "trialing", "past_due", "unpaid", "incomplete", "paused"]);

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

async function idHash(userId: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`delete-account:${userId}`));
  return Array.from(new Uint8Array(digest).slice(0, 8), (b) => b.toString(16).padStart(2, "0")).join("");
}

function log(step: string, details: Record<string, unknown> = {}) {
  console.log(`[DELETE-ACCOUNT] ${step} ${JSON.stringify(details)}`);
}

Deno.serve(async (req) => {
  const cors = getCorsHeaders(req);
  const respond = (status: number, body: Record<string, unknown>) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return respond(405, { error: "method_not_allowed" });

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return respond(500, { error: "not_configured" });
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  // 1. Who.
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return respond(401, { error: "auth_required" });
  const { data: userData, error: userError } = await admin.auth.getUser(token);
  const user = userData?.user;
  if (userError || !user?.id) return respond(401, { error: "auth_required" });

  const body = await req.json().catch(() => null) as { confirm?: unknown } | null;
  if (body?.confirm !== "DELETE") {
    return respond(400, { error: "confirmation_required", message: 'Send { "confirm": "DELETE" } to delete the account.' });
  }

  const who = await idHash(user.id);

  try {
    // 2. Staff, and approvers of shared content.
    const { data: roles, error: rolesError } = await admin.from("user_roles").select("role").eq("user_id", user.id);
    if (rolesError) throw new Error(`roles: ${rolesError.message}`);
    const { data: approvals, error: approvalsError } = await admin
      .from("curriculum_chat_approvals")
      .select("id")
      .eq("approved_by", user.id)
      .limit(1);
    if (approvalsError) throw new Error(`approvals: ${approvalsError.message}`);
    if ((roles ?? []).some((r) => STAFF_ROLES.includes(r.role)) || (approvals ?? []).length > 0) {
      log("refused staff account", { who });
      return respond(409, {
        error: "staff_account",
        message: "This account manages or approved shared content, so an admin has to remove it. Nothing was deleted.",
      });
    }

    // 3. Billing.
    const { data: subscriber, error: subscriberError } = await admin
      .from("subscribers")
      .select("stripe_customer_id")
      .eq("user_id", user.id)
      .maybeSingle();
    if (subscriberError) throw new Error(`subscribers: ${subscriberError.message}`);
    const storedCustomer = subscriber?.stripe_customer_id ?? null;

    let cancelled = 0;
    const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
    if (!stripeKey && storedCustomer) {
      log("no Stripe key for an account with a customer", { who });
      return respond(502, { error: "billing_unavailable", message: "The subscription could not be checked. Nothing was deleted." });
    }
    if (stripeKey) {
      try {
        const stripe = new Stripe(stripeKey, { apiVersion: "2025-08-27.basil" });
        const customers = new Set<string>();
        // Asked directly as well: the shared lookup treats a failed read of the
        // stored customer as "none", which would skip a live subscription here.
        if (storedCustomer) {
          const customer = await stripe.customers.retrieve(storedCustomer).catch((e: { code?: string }) => {
            // Stripe says it has no such customer, so there is nothing to cancel on it.
            if (e?.code === "resource_missing") return null;
            throw e;
          });
          if (customer && !customer.deleted && (!customer.metadata?.user_id || customer.metadata.user_id === user.id)) {
            customers.add(customer.id);
          }
        }
        const resolved = await resolveStripeCustomerId(stripe, admin, user, (step) => log(step, { who }));
        if (resolved) customers.add(resolved);

        const billable: Stripe.Subscription[] = [];
        for (const customer of customers) {
          const subs = await stripe.subscriptions.list({ customer, status: "all", limit: 100 });
          billable.push(...subs.data.filter((s: Stripe.Subscription) => BILLABLE_STATUSES.has(s.status)));
        }
        // The Stripe account also sells Hikaya, under the same prices, and a
        // customer can be matched by email. Checkout here stamps every
        // subscription with the buyer's id, so one stamped with another id was
        // not bought by this account, and one with no stamp needs a person.
        if (billable.some((sub) => !sub.metadata?.user_id)) {
          log("a subscription does not say whose it is", { who });
          return respond(502, { error: "billing_unavailable", message: "A subscription could not be matched to this account. Nothing was deleted." });
        }
        for (const sub of billable.filter((sub) => sub.metadata.user_id === user.id)) {
          await stripe.subscriptions.cancel(sub.id);
          cancelled += 1;
        }
      } catch (e) {
        log("billing failed", { who, cancelled, message: messageOf(e) });
        return respond(502, {
          error: "billing_cancel_failed",
          message: "The subscription could not be checked or cancelled. Nothing was deleted.",
        });
      }
    }

    // 4. Files.
    const files = await removeLearnerFiles(admin, user.id);

    // 5. Rows without a foreign key that would take them.
    const steps: Array<[string, () => PromiseLike<{ error: { message: string } | null }>]> = [
      ["usage_counters", () => admin.from("usage_counters").delete().eq("user_id", user.id)],
      ["llm_usage_logs", () => admin.from("llm_usage_logs").delete().eq("user_id", user.id)],
      ["feature_metrics", () => admin.from("feature_metrics").delete().eq("user_id", user.id)],
      [
        "training_examples (own voice)",
        () => admin.from("training_examples").delete().eq("corrector_id", user.id).eq("source_table", "learner_audio"),
      ],
      ["training_examples", () => admin.from("training_examples").update({ corrector_id: null }).eq("corrector_id", user.id)],
    ];
    for (const [name, step] of steps) {
      const { error } = await step();
      if (error) throw new Error(`${name}: ${error.message}`);
    }

    // 6. The account, and through its foreign keys every other row.
    const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);
    if (deleteError) throw new Error(`deleteUser: ${deleteError.message}`);

    log("deleted", { who, cancelled, files });
    return respond(200, { deleted: true, subscriptions_cancelled: cancelled });
  } catch (e) {
    log("failed", { who, message: messageOf(e) });
    return respond(500, {
      error: "delete_failed",
      message: "The account was not deleted. Please try again.",
    });
  }
});
