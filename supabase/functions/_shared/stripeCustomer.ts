/**
 * Resolve the Stripe customer that belongs to a signed-in user.
 *
 * Matching on email alone binds a person to whatever customer happens to carry
 * that address, so these rules apply instead:
 *
 *  1. The customer id stored on the user's own `subscribers` row wins (looked
 *     up by user_id), unless that customer is deleted or is tagged with a
 *     different user.
 *  2. Otherwise fall back to an email search, but only for an account whose
 *     email is confirmed, and never to a customer tagged with another user's
 *     id. A customer tagged with this user's id is preferred over an untagged
 *     one.
 *  3. A legacy (untagged) match is tagged with `metadata.user_id` so every later
 *     lookup is id-bound.
 */
import type Stripe from "https://esm.sh/stripe@18.5.0";

export interface StripeCustomerUser {
  id: string;
  email?: string | null;
  email_confirmed_at?: string | null;
  confirmed_at?: string | null;
}

// Loose type for the supabase client, so this module does not
// depend on a particular client version.
// A structural type for the query chain trips TS2589 against the clients'
// own generics, and the callers use two supabase-js versions.
// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (table: string) => any };

type Log = (step: string, details?: Record<string, unknown>) => void;

function isDeleted(c: Stripe.Customer | Stripe.DeletedCustomer): c is Stripe.DeletedCustomer {
  return (c as Stripe.DeletedCustomer).deleted === true;
}

export async function resolveStripeCustomerId(
  stripe: Stripe,
  db: Db,
  user: StripeCustomerUser,
  log: Log = () => {},
): Promise<string | null> {
  // 1. Stored, id-bound customer.
  try {
    const { data } = await db
      .from("subscribers")
      .select("stripe_customer_id")
      .eq("user_id", user.id)
      .maybeSingle();
    const storedId = (data as { stripe_customer_id?: string | null } | null)?.stripe_customer_id;
    if (storedId) {
      const customer = await stripe.customers.retrieve(storedId);
      if (!isDeleted(customer)) {
        const owner = customer.metadata?.user_id;
        if (!owner || owner === user.id) return customer.id;
        log("Stored customer belongs to another user; ignoring", { customerId: storedId });
      }
    }
  } catch (e) {
    log("Stored customer lookup failed", { message: e instanceof Error ? e.message : String(e) });
  }

  // 2. Email fallback, confirmed addresses only.
  if (!user.email) return null;
  if (!(user.email_confirmed_at ?? user.confirmed_at)) {
    log("Email not confirmed; skipping email-based customer match");
    return null;
  }
  const found = await stripe.customers.list({ email: user.email, limit: 10 });
  const candidates = found.data.filter((c: Stripe.Customer) => {
    const owner = c.metadata?.user_id;
    return !owner || owner === user.id;
  });
  const match = candidates.find((c: Stripe.Customer) => c.metadata?.user_id === user.id) ?? candidates[0];
  if (!match) return null;

  // 3. Backfill the binding for a legacy match.
  if (match.metadata?.user_id !== user.id) {
    try {
      await stripe.customers.update(match.id, { metadata: { user_id: user.id } });
    } catch (e) {
      log("Customer backfill failed", { message: e instanceof Error ? e.message : String(e) });
    }
  }
  return match.id;
}
