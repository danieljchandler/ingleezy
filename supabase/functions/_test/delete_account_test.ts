import { assert, assertEquals, assertStringIncludes } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { jsonRequest, loadFunction, optionsRequest, type UpstreamCall } from "./harness.ts";
import { json } from "./upstreams.ts";

/**
 * delete-account: a learner deletes their own account from Settings.
 *
 * What must hold (must-not-break.json, "account-deletion-order"):
 *   - the Stripe subscription is cancelled before anything is deleted, and a
 *     failed cancellation deletes nothing;
 *   - the account deleted is the caller's, from their token, whatever the body
 *     says, and every file removed is under that caller's own folders;
 *   - nothing happens without `{ confirm: "DELETE" }`;
 *   - staff, and anyone who approved shared content, are refused up front;
 *   - a step that fails before the last one leaves the account in place.
 */

const USER = "00000000-0000-4000-8000-000000000001";
const OTHER = "00000000-0000-4000-8000-0000000000ff";

interface Options {
  authOk?: boolean;
  roles?: string[];
  customer?: string | null;
  subscriptions?: Array<{ id: string; status: string; metadata?: Record<string, string> }>;
  cancelFails?: boolean;
  /** The customer id stored on the learner's own subscribers row. */
  storedCustomer?: string | null;
  retrieveFails?: boolean;
  approvals?: Array<{ id: string }>;
  /** Supabase Storage listing: `${bucket}:${folder}` → entries. */
  listings?: Record<string, Array<{ name: string; id: string | null }>>;
}

function upstreams(options: Options = {}) {
  const {
    authOk = true,
    roles = [],
    customer = null,
    subscriptions = [],
    cancelFails = false,
    storedCustomer = null,
    retrieveFails = false,
    approvals = [],
    listings = {},
  } = options;

  return {
    "/rest/v1/subscribers": () => json(storedCustomer ? [{ stripe_customer_id: storedCustomer }] : []),
    "/rest/v1/curriculum_chat_approvals": () => json(approvals),
    "/auth/v1/user": () =>
      authOk
        ? json({
          id: USER,
          email: "learner@example.com",
          email_confirmed_at: "2026-01-01T00:00:00Z",
          aud: "authenticated",
          role: "authenticated",
        })
        : json({ message: "invalid claim" }, 401),
    "/auth/v1/admin/users/": () => json({}),
    "/rest/v1/user_roles": () => json(roles.map((role) => ({ role }))),
    "/storage/v1/object/list/": async (request: Request) => {
      const bucket = new URL(request.url).pathname.split("/").at(-1)!;
      const { prefix } = await request.json() as { prefix: string };
      return json(listings[`${bucket}:${prefix}`] ?? []);
    },
    "/storage/v1/object/": () => json([]),
    "api.stripe.com": (request: Request) => {
      const url = new URL(request.url);
      if (url.pathname.startsWith("/v1/customers/")) {
        if (retrieveFails) return json({ error: { message: "stripe is down", type: "api_error" } }, 500);
        return json({ id: url.pathname.split("/").at(-1), metadata: { user_id: USER } });
      }
      if (url.pathname === "/v1/customers") {
        return json({
          object: "list",
          data: customer ? [{ id: customer, email: "learner@example.com", metadata: { user_id: USER } }] : [],
        });
      }
      if (url.pathname === "/v1/subscriptions" && request.method === "GET") {
        return json({ object: "list", data: subscriptions, has_more: false });
      }
      if (url.pathname.startsWith("/v1/subscriptions/") && request.method === "DELETE") {
        if (cancelFails) return json({ error: { message: "stripe is down", type: "api_error" } }, 500);
        return json({ id: url.pathname.split("/").at(-1), status: "canceled" });
      }
      return json({ object: "list", data: [] });
    },
  };
}

const deleteUserCalls = (calls: UpstreamCall[]) =>
  calls.filter((c) => c.url.includes("/auth/v1/admin/users/") && c.method === "DELETE");
const cancelCalls = (calls: UpstreamCall[]) =>
  calls.filter((c) => c.url.includes("api.stripe.com/v1/subscriptions/") && c.method === "DELETE");
const storageRemoves = (calls: UpstreamCall[]) =>
  calls.filter((c) => c.url.includes("/storage/v1/object/") && !c.url.includes("/list/") && c.method === "DELETE");

Deno.test("delete-account answers the CORS preflight", async () => {
  const fn = await loadFunction("delete-account", { upstreams: upstreams() });
  try {
    const response = await fn.handler(optionsRequest("delete-account"));
    assertEquals(response.status, 200);
    assertEquals(response.headers.get("access-control-allow-origin"), "https://ingleezy.app");
  } finally {
    fn.restore();
  }
});

Deno.test("delete-account deletes nothing without the typed confirmation", async () => {
  const fn = await loadFunction("delete-account", { upstreams: upstreams({ customer: "cus_1" }) });
  try {
    for (const body of [{}, { confirm: "delete" }, { confirm: true }, null]) {
      const response = await fn.handler(jsonRequest("delete-account", body));
      assertEquals(response.status, 400, `accepted ${JSON.stringify(body)}`);
      assertEquals((await response.json()).error, "confirmation_required");
    }
    assertEquals(deleteUserCalls(fn.calls).length, 0);
    assertEquals(cancelCalls(fn.calls).length, 0);
    assertEquals(fn.callsTo("api.stripe.com").length, 0);
  } finally {
    fn.restore();
  }
});

Deno.test("delete-account refuses a caller Auth does not recognise", async () => {
  const fn = await loadFunction("delete-account", { upstreams: upstreams({ authOk: false }) });
  try {
    const response = await fn.handler(jsonRequest("delete-account", { confirm: "DELETE" }));
    assertEquals(response.status, 401);
    assertEquals(deleteUserCalls(fn.calls).length, 0);

    const anonymous = await fn.handler(jsonRequest("delete-account", { confirm: "DELETE" }, { jwt: null }));
    assertEquals(anonymous.status, 401);
  } finally {
    fn.restore();
  }
});

Deno.test("delete-account refuses a staff account and touches nothing", async () => {
  for (const role of ["admin", "content_reviewer", "recorder"]) {
    const fn = await loadFunction("delete-account", { upstreams: upstreams({ roles: ["user", role] }) });
    try {
      const response = await fn.handler(jsonRequest("delete-account", { confirm: "DELETE" }));
      assertEquals(response.status, 409, role);
      assertEquals((await response.json()).error, "staff_account");
      assertEquals(deleteUserCalls(fn.calls).length, 0);
      assertEquals(fn.callsTo("api.stripe.com").length, 0);
      assertEquals(storageRemoves(fn.calls).length, 0);
    } finally {
      fn.restore();
    }
  }
});

Deno.test("delete-account cancels every billable subscription before deleting the user", async () => {
  const fn = await loadFunction("delete-account", {
    upstreams: upstreams({
      customer: "cus_live",
      subscriptions: [
        { id: "sub_active", status: "active", metadata: { user_id: USER } },
        { id: "sub_trial", status: "trialing", metadata: { user_id: USER } },
        { id: "sub_old", status: "canceled" },
      ],
    }),
  });
  try {
    const response = await fn.handler(jsonRequest("delete-account", { confirm: "DELETE" }));
    assertEquals(response.status, 200);
    assertEquals(await response.json(), { deleted: true, subscriptions_cancelled: 2 });

    const cancelled = cancelCalls(fn.calls).map((c) => new URL(c.url).pathname);
    assertEquals(cancelled.sort(), ["/v1/subscriptions/sub_active", "/v1/subscriptions/sub_trial"]);

    // Order: the last cancellation comes before the user is deleted.
    const lastCancel = fn.calls.findLastIndex((c) => cancelCalls([c]).length === 1);
    const deletion = fn.calls.findIndex((c) => deleteUserCalls([c]).length === 1);
    assert(lastCancel >= 0 && deletion > lastCancel, "the user was deleted before Stripe was cancelled");

    // And the subscriptions listed were the resolved customer's.
    const listed = fn.calls.find((c) => c.url.includes("/v1/subscriptions?"));
    assertStringIncludes(listed?.url ?? "", "customer=cus_live");
  } finally {
    fn.restore();
  }
});

Deno.test("delete-account deletes nothing when a cancellation fails", async () => {
  const fn = await loadFunction("delete-account", {
    upstreams: upstreams({
      customer: "cus_live",
      subscriptions: [{ id: "sub_active", status: "active", metadata: { user_id: USER } }],
      cancelFails: true,
    }),
  });
  try {
    const response = await fn.handler(jsonRequest("delete-account", { confirm: "DELETE" }));
    assertEquals(response.status, 502);
    assertEquals((await response.json()).error, "billing_cancel_failed");
    assertEquals(deleteUserCalls(fn.calls).length, 0);
    assertEquals(storageRemoves(fn.calls).length, 0);
    assertEquals(fn.callsTo("/rest/v1/usage_counters").length, 0);
  } finally {
    fn.restore();
  }
});

Deno.test("delete-account leaves a subscription another account bought alone", async () => {
  const fn = await loadFunction("delete-account", {
    upstreams: upstreams({
      customer: "cus_shared",
      subscriptions: [
        { id: "sub_active", status: "active", metadata: { user_id: USER } },
        { id: "sub_elsewhere", status: "active", metadata: { user_id: "00000000-0000-4000-8000-0000000000ff" } },
      ],
    }),
  });
  try {
    const response = await fn.handler(jsonRequest("delete-account", { confirm: "DELETE" }));
    assertEquals(await response.json(), { deleted: true, subscriptions_cancelled: 1 });
    assertEquals(cancelCalls(fn.calls).map((c) => new URL(c.url).pathname), ["/v1/subscriptions/sub_active"]);
  } finally {
    fn.restore();
  }
});

Deno.test("delete-account cancels and deletes nothing when a subscription does not say whose it is", async () => {
  const fn = await loadFunction("delete-account", {
    upstreams: upstreams({
      customer: "cus_legacy",
      subscriptions: [
        { id: "sub_active", status: "active", metadata: { user_id: USER } },
        { id: "sub_unmarked", status: "active", metadata: {} },
      ],
    }),
  });
  try {
    const response = await fn.handler(jsonRequest("delete-account", { confirm: "DELETE" }));
    assertEquals(response.status, 502);
    assertEquals((await response.json()).error, "billing_unavailable");
    assertEquals(cancelCalls(fn.calls).length, 0);
    assertEquals(deleteUserCalls(fn.calls).length, 0);
    assertEquals(storageRemoves(fn.calls).length, 0);
  } finally {
    fn.restore();
  }
});

Deno.test("delete-account deletes the caller, never an id named in the body", async () => {
  const fn = await loadFunction("delete-account", { upstreams: upstreams() });
  try {
    const response = await fn.handler(
      jsonRequest("delete-account", { confirm: "DELETE", user_id: OTHER, userId: OTHER }),
    );
    assertEquals(response.status, 200);
    assertEquals((await response.json()).subscriptions_cancelled, 0);

    const deletions = deleteUserCalls(fn.calls);
    assertEquals(deletions.length, 1);
    assert(deletions[0].url.endsWith(`/admin/users/${USER}`), deletions[0].url);
    assert(!fn.calls.some((c) => c.url.includes(OTHER) || (c.body ?? "").includes(OTHER)), "the other id reached an upstream");
  } finally {
    fn.restore();
  }
});

Deno.test("delete-account removes the learner's files, and only from their own folders", async () => {
  const fn = await loadFunction("delete-account", {
    upstreams: upstreams({
      listings: {
        [`avatars:${USER}`]: [{ name: "avatar-1.jpg", id: "o1" }],
        [`tutor-audio-clips:${USER}`]: [{ name: "upload-1", id: null }],
        [`tutor-audio-clips:${USER}/upload-1`]: [
          { name: "source.mp3", id: "o2" },
          { name: "word-1.wav", id: "o3" },
        ],
        [`flashcard-audio:jingles/${USER}`]: [{ name: "w-1.mp3", id: "o4" }],
        [`flashcard-images:mnemonic/${USER}`]: [{ name: ".emptyFolderPlaceholder", id: "o5" }],
      },
    }),
  });
  try {
    const response = await fn.handler(jsonRequest("delete-account", { confirm: "DELETE" }));
    assertEquals(response.status, 200);

    const removed = storageRemoves(fn.calls).flatMap((c) => {
      const bucket = new URL(c.url).pathname.split("/").at(-1);
      return (JSON.parse(c.body ?? "{}").prefixes as string[]).map((p) => `${bucket}:${p}`);
    });
    assertEquals(removed.sort(), [
      `avatars:${USER}/avatar-1.jpg`,
      `flashcard-audio:jingles/${USER}/w-1.mp3`,
      `tutor-audio-clips:${USER}/upload-1/source.mp3`,
      `tutor-audio-clips:${USER}/upload-1/word-1.wav`,
    ]);

    // Every bucket a learner writes to was looked at.
    const listedBuckets = new Set(fn.callsTo("/storage/v1/object/list/").map((c) => new URL(c.url).pathname.split("/").at(-1)));
    for (const bucket of ["avatars", "meme-uploads", "tutor-audio-clips", "feedback-screenshots", "learner-audio", "flashcard-audio", "flashcard-images"]) {
      assert(listedBuckets.has(bucket), `${bucket} was not checked`);
    }

    // Files go before the account does.
    const lastRemove = fn.calls.findLastIndex((c) => storageRemoves([c]).length === 1);
    const deletion = fn.calls.findIndex((c) => deleteUserCalls([c]).length === 1);
    assert(deletion > lastRemove);
  } finally {
    fn.restore();
  }
});

Deno.test("delete-account refuses someone who approved shared content, before touching anything", async () => {
  const fn = await loadFunction("delete-account", { upstreams: upstreams({ approvals: [{ id: "a1" }], customer: "cus_1" }) });
  try {
    const response = await fn.handler(jsonRequest("delete-account", { confirm: "DELETE" }));
    assertEquals(response.status, 409);
    const body = await response.json();
    assertEquals(body.error, "staff_account");
    assertStringIncludes(body.message, "an admin has to remove it");
    const asked = fn.callsTo("/rest/v1/curriculum_chat_approvals")[0];
    assertStringIncludes(asked.url, `approved_by=eq.${USER}`);
    assertEquals(fn.callsTo("api.stripe.com").length, 0);
    assertEquals(deleteUserCalls(fn.calls).length, 0);
  } finally {
    fn.restore();
  }
});

Deno.test("delete-account deletes nothing when the stored customer cannot be read", async () => {
  // The shared lookup would report this as "no customer".
  const fn = await loadFunction("delete-account", { upstreams: upstreams({ storedCustomer: "cus_live", retrieveFails: true }) });
  try {
    const response = await fn.handler(jsonRequest("delete-account", { confirm: "DELETE" }));
    assertEquals(response.status, 502);
    assertEquals(deleteUserCalls(fn.calls).length, 0);
    assertEquals(fn.callsTo("/storage/v1/").length, 0);
  } finally {
    fn.restore();
  }
});

Deno.test("delete-account without a Stripe key works only for an account that never paid", async () => {
  for (const [storedCustomer, status] of [["cus_live", 502], [null, 200]] as const) {
    const fn = await loadFunction("delete-account", {
      env: { STRIPE_SECRET_KEY: undefined },
      upstreams: upstreams({ storedCustomer }),
    });
    try {
      const response = await fn.handler(jsonRequest("delete-account", { confirm: "DELETE" }));
      assertEquals(response.status, status);
      assertEquals(deleteUserCalls(fn.calls).length, status === 200 ? 1 : 0);
    } finally {
      fn.restore();
    }
  }
});

Deno.test("delete-account keeps the account when an earlier step fails", async () => {
  for (
    const failing of [
      "/rest/v1/user_roles",
      "/rest/v1/subscribers",
      "/storage/v1/object/list/",
      "/rest/v1/usage_counters",
      "/rest/v1/training_examples",
    ]
  ) {
    const all = upstreams();
    const fn = await loadFunction("delete-account", {
      upstreams: { ...all, [failing]: () => json({ message: "down", error: "down" }, 500) },
    });
    try {
      const response = await fn.handler(jsonRequest("delete-account", { confirm: "DELETE" }));
      assertEquals(response.status, 500, failing);
      const body = await response.json();
      assertEquals(body.error, "delete_failed");
      assertStringIncludes(body.message, "not deleted");
      assertEquals(deleteUserCalls(fn.calls).length, 0, failing);
    } finally {
      fn.restore();
    }
  }
});

Deno.test("delete-account clears the rows that have no foreign key", async () => {
  const fn = await loadFunction("delete-account", { upstreams: upstreams() });
  try {
    const response = await fn.handler(jsonRequest("delete-account", { confirm: "DELETE" }));
    assertEquals(response.status, 200);

    for (const table of ["usage_counters", "llm_usage_logs", "feature_metrics"]) {
      const call = fn.callsTo(`/rest/v1/${table}`).find((c) => c.method === "DELETE");
      assertStringIncludes(call?.url ?? "", `user_id=eq.${USER}`, table);
    }

    const voice = fn.callsTo("/rest/v1/training_examples").find((c) => c.method === "DELETE");
    assertStringIncludes(voice?.url ?? "", `corrector_id=eq.${USER}`);
    assertStringIncludes(voice?.url ?? "", "source_table=eq.learner_audio");

    const detached = fn.callsTo("/rest/v1/training_examples").find((c) => c.method === "PATCH");
    assertEquals(JSON.parse(detached?.body ?? "{}"), { corrector_id: null });
  } finally {
    fn.restore();
  }
});

Deno.test("delete-account requires a verified JWT at the gateway", async () => {
  const config = await Deno.readTextFile(new URL("../../config.toml", import.meta.url));
  const block = config.match(/\[functions\.delete-account\]\s*\n\s*verify_jwt\s*=\s*(\w+)/);
  assertEquals(block?.[1], "true");
});
