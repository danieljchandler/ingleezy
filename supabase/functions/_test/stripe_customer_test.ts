import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { resolveStripeCustomerId } from "../_shared/stripeCustomer.ts";
import type Stripe from "https://esm.sh/stripe@18.5.0";

/**
 * stripeCustomer: binding a signed-in user to a Stripe customer.
 * Driven with hand-rolled fakes for the Stripe client and the subscribers table.
 */

const USER = { id: "u1", email: "a@example.com", email_confirmed_at: "2026-01-01T00:00:00Z" };

function fakeDb(storedId: string | null) {
  return {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: () => Promise.resolve({ data: storedId ? { stripe_customer_id: storedId } : null }),
        }),
      }),
    }),
  };
}

function fakeStripe(opts: {
  list?: Array<{ id: string; metadata?: Record<string, string> }>;
  retrieve?: Record<string, { id: string; metadata?: Record<string, string>; deleted?: boolean }>;
}) {
  const updates: Array<{ id: string; params: unknown }> = [];
  const stripe = {
    customers: {
      list: () => Promise.resolve({ data: opts.list ?? [] }),
      retrieve: (id: string) => Promise.resolve(opts.retrieve?.[id] ?? { id, deleted: true }),
      update: (id: string, params: unknown) => {
        updates.push({ id, params });
        return Promise.resolve({});
      },
    },
  };
  return { stripe: stripe as unknown as Stripe, updates };
}

Deno.test("stripeCustomer prefers the stored customer id over an email match", async () => {
  const { stripe, updates } = fakeStripe({
    list: [{ id: "cus_by_email" }],
    retrieve: { cus_stored: { id: "cus_stored", metadata: { user_id: "u1" } } },
  });
  assertEquals(await resolveStripeCustomerId(stripe, fakeDb("cus_stored"), USER), "cus_stored");
  assertEquals(updates.length, 0);
});

Deno.test("stripeCustomer ignores a stored customer tagged with another user", async () => {
  const { stripe } = fakeStripe({
    retrieve: { cus_stored: { id: "cus_stored", metadata: { user_id: "someone-else" } } },
  });
  assertEquals(await resolveStripeCustomerId(stripe, fakeDb("cus_stored"), USER), null);
});

Deno.test("stripeCustomer skips customers tagged for others, prefers its own, and backfills legacy ones", async () => {
  const other = fakeStripe({ list: [{ id: "cus_x", metadata: { user_id: "u2" } }] });
  assertEquals(await resolveStripeCustomerId(other.stripe, fakeDb(null), USER), null);

  const own = fakeStripe({ list: [{ id: "cus_legacy" }, { id: "cus_own", metadata: { user_id: "u1" } }] });
  assertEquals(await resolveStripeCustomerId(own.stripe, fakeDb(null), USER), "cus_own");
  assertEquals(own.updates.length, 0);

  const legacy = fakeStripe({ list: [{ id: "cus_legacy" }] });
  assertEquals(await resolveStripeCustomerId(legacy.stripe, fakeDb(null), USER), "cus_legacy");
  assertEquals(legacy.updates, [{ id: "cus_legacy", params: { metadata: { user_id: "u1" } } }]);
});

Deno.test("stripeCustomer refuses an email match for an unconfirmed address", async () => {
  const { stripe } = fakeStripe({ list: [{ id: "cus_by_email" }] });
  assertEquals(
    await resolveStripeCustomerId(stripe, fakeDb(null), { ...USER, email_confirmed_at: null }),
    null,
  );
});
