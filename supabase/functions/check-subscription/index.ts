import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2?deps=@supabase/storage-js@2.10.4";
import { getCorsHeaders } from "../_shared/cors.ts";
import { resolveStripeCustomerId } from "../_shared/stripeCustomer.ts";

/** Rewarded referrals one referrer can earn per rolling 30 days. */
const MAX_REWARDS_PER_30_DAYS = 10;

/** Thrown for a caller we cannot identify; mapped to 401 rather than 500. */
class AuthError extends Error {}


const logStep = (step: string, details?: any) => {
  const detailsStr = details ? ` - ${JSON.stringify(details)}` : '';
  console.log(`[CHECK-SUBSCRIPTION] ${step}${detailsStr}`);
};

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const supabaseClient = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    { auth: { persistSession: false } }
  );

  try {
    logStep("Function started");

    const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
    if (!stripeKey) throw new Error("STRIPE_SECRET_KEY is not set");
    logStep("Stripe key verified");

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) throw new AuthError("No authorization header provided");
    logStep("Authorization header found");

    const token = authHeader.replace("Bearer ", "");
    logStep("Authenticating user with token");

    const { data: userData, error: userError } = await supabaseClient.auth.getUser(token);
    if (userError) throw new AuthError(`Authentication error: ${userError.message}`);
    const user = userData.user;
    if (!user?.email) throw new AuthError("User not authenticated or email not available");
    logStep("User authenticated", { userId: user.id, email: user.email });

    // Persist what Stripe told us into `subscribers`, which is what
    // _shared/usageCap.ts reads on every AI request. Stripe stays the source
    // of truth; this row is the cache the per-tier allowances run on — without
    // the write, subscription_tier goes stale and the tier ladder guesses.
    // Failures are logged and swallowed: an unwritable cache must not break
    // the subscription check itself.
    const persist = async (fields: {
      subscribed: boolean;
      tier: string | null;
      subscriptionEnd: string | null;
      stripeCustomerId: string | null;
    }) => {
      try {
        const { error } = await supabaseClient.from("subscribers").upsert(
          {
            email: user.email,
            user_id: user.id,
            // Never overwrite a stored customer id with null (complimentary and
            // no-customer rows pass null).
            ...(fields.stripeCustomerId ? { stripe_customer_id: fields.stripeCustomerId } : {}),
            subscribed: fields.subscribed,
            subscription_tier: fields.tier,
            subscription_end: fields.subscriptionEnd,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "email" },
        );
        if (error) logStep("subscribers upsert failed", { message: error.message });
      } catch (e) {
        logStep("subscribers upsert threw", { message: e instanceof Error ? e.message : String(e) });
      }
    };

    // Complimentary access (investors, partners, press): the `complimentary`
    // role grants top-tier access without ever touching Stripe. Checked before
    // the Stripe lookup so these accounts stay unlocked even if they have no
    // customer record at all. Cached into `subscribers` like a paid row so the
    // per-tier allowances in _shared/usageCap.ts see the same picture.
    const { data: compRole } = await supabaseClient
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .eq("role", "complimentary")
      .maybeSingle();

    if (compRole) {
      logStep("Complimentary access granted", { userId: user.id });
      // The cached row expires after 24h (usageCap treats a past end date as
      // unsubscribed), so a revoked role stops unlocking paid features without
      // waiting for the client to call this function again. The client still
      // sees no end date.
      const cacheUntil = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      await persist({ subscribed: true, tier: "allin", subscriptionEnd: cacheUntil, stripeCustomerId: null });
      return new Response(
        JSON.stringify({ subscribed: true, tier: "allin", complimentary: true, subscription_end: null }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 },
      );
    }

    const stripe = new Stripe(stripeKey, { apiVersion: "2025-08-27.basil" });

    const resolvedCustomerId = await resolveStripeCustomerId(stripe, supabaseClient, user, logStep);

    if (!resolvedCustomerId) {
      logStep("No customer found, returning unsubscribed state");
      await persist({ subscribed: false, tier: null, subscriptionEnd: null, stripeCustomerId: null });
      return new Response(JSON.stringify({ subscribed: false, tier: null }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      });
    }

    const customerId = resolvedCustomerId;
    logStep("Found Stripe customer", { customerId });

    const subscriptions = await stripe.subscriptions.list({
      customer: customerId,
      status: "active",
      limit: 1,
    });
    const hasActiveSub = subscriptions.data.length > 0;
    let productId = null;
    let subscriptionEnd = null;
    let tier = null;

    if (hasActiveSub) {
      const subscription = subscriptions.data[0];
      // Stripe's 2025-08-27.basil API moved `current_period_end` onto each
      // subscription item; fall back to the top-level field for older fixtures.
      const legacy = subscription as { current_period_end?: number | null };
      const periodEnd = subscription.items?.data?.[0]?.current_period_end ?? legacy.current_period_end ?? null;
      subscriptionEnd = periodEnd ? new Date(periodEnd * 1000).toISOString() : null;
      logStep("Active subscription found", { subscriptionId: subscription.id, endDate: subscriptionEnd });
      productId = subscription.items.data[0].price.product;
      
      // Map product ID to tier name. Annual prices must be created under
      // these same two products in Stripe — then this mapping covers both
      // cadences with no code change.
      if (productId === "prod_U77NfmTFN3mabx") {
        tier = "standard";
      } else if (productId === "prod_U77OH1rRl0YAiF") {
        tier = "allin";
      }
      logStep("Determined subscription tier", { productId, tier });
    } else {
      logStep("No active subscription found");
    }

    await persist({
      subscribed: hasActiveSub,
      tier,
      subscriptionEnd,
      stripeCustomerId: customerId,
    });

    // Referral conversion (D4): once a referred learner has an active
    // subscription AND has actually paid an invoice (a free trial or a fully
    // discounted first invoice proves nothing), their redemption graduates
    // pending → converted and the referrer earns a $5 customer-balance credit
    // toward their next invoice. Two abuse limits: the paid-invoice gate, and
    // at most MAX_REWARDS_PER_30_DAYS rewarded redemptions per referrer in a
    // rolling 30 days (over the cap the row stays 'converted', unrewarded).
    if (hasActiveSub) {
      try {
        const { data: pendingRows } = await supabaseClient
          .from("referral_redemptions")
          .select("id")
          .eq("referred_user_id", user.id)
          .eq("status", "pending")
          .limit(1);
        const hasPending = Array.isArray(pendingRows) && pendingRows.length > 0;
        let hasPaid = false;
        if (hasPending) {
          const invoices = await stripe.invoices.list({ customer: customerId, status: "paid", limit: 10 });
          hasPaid = invoices.data.some((inv: { amount_paid?: number }) => (inv.amount_paid ?? 0) > 0);
          if (!hasPaid) logStep("Referral not converted: no paid invoice yet");
        }
        if (hasPending && hasPaid) {
          const { data: claimed } = await supabaseClient
            .from("referral_redemptions")
            .update({ status: "converted", converted_at: new Date().toISOString() })
            .eq("referred_user_id", user.id)
            .eq("status", "pending")
            .select("id, referrer_id");
          const redemption = (claimed as Array<{ id: string; referrer_id: string }> | null)?.[0];
          if (redemption) {
            logStep("Referral converted", { redemptionId: redemption.id });
            const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
            const { count: recentRewards } = await supabaseClient
              .from("referral_redemptions")
              .select("id", { count: "exact", head: true })
              .eq("referrer_id", redemption.referrer_id)
              .eq("status", "rewarded")
              .gte("rewarded_at", since);
            if ((recentRewards ?? 0) >= MAX_REWARDS_PER_30_DAYS) {
              logStep("Referrer at reward cap; not credited", { referrerId: redemption.referrer_id });
            } else {
              const { data: referrerUser } = await supabaseClient.auth.admin.getUserById(
                redemption.referrer_id,
              );
              const referrer = referrerUser?.user;
              const referrerCustomerId = referrer
                ? await resolveStripeCustomerId(stripe, supabaseClient, referrer, logStep)
                : null;
              if (referrerCustomerId) {
                await stripe.customers.createBalanceTransaction(referrerCustomerId, {
                  amount: -500, // $5.00 credit toward the next invoice
                  currency: "usd",
                  description: "Referral reward — your invite subscribed",
                });
                await supabaseClient
                  .from("referral_redemptions")
                  .update({ status: "rewarded", rewarded_at: new Date().toISOString() })
                  .eq("id", redemption.id);
                logStep("Referrer credited", { customerId: referrerCustomerId });
              } else {
                // No Stripe customer yet — the row stays 'converted' and the
                // credit can be granted when they first subscribe (visible in
                // their referral card meanwhile).
                logStep("Referrer has no Stripe customer yet", { referrerId: redemption.referrer_id });
              }
            }
          }
        }
      } catch (e) {
        logStep("Referral conversion failed", { message: e instanceof Error ? e.message : String(e) });
      }
    }

    return new Response(JSON.stringify({
      subscribed: hasActiveSub,
      tier,
      product_id: productId,
      subscription_end: subscriptionEnd
    }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logStep("ERROR in check-subscription", { message: errorMessage });
    return new Response(JSON.stringify({ error: errorMessage }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: error instanceof AuthError ? 401 : 500,
    });
  }
});
