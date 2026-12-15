import { assert, assertEquals, assertStringIncludes } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { jsonRequest, loadFunction, optionsRequest } from "./harness.ts";
import { json, type UpstreamHandler } from "./upstreams.ts";

/**
 * The two functions behind the voice call, and the one behind Learn from X.
 *
 * `realtime-session-token` is the only place the long-lived `OPENAI_API_KEY`
 * is used. It mints a short-lived client secret so the browser can do the WebRTC
 * SDP exchange with OpenAI directly — the key never reaches the page, and the
 * SDP never passes through the edge runtime, which corrupts multipart payloads
 * and produces OpenAI's "failed to unmarshal SDP: EOF". It also keeps a
 * compatibility path for stale bundles that still post an offer here.
 *
 * `scrape-x-post` fetches an arbitrary URL through Jina Reader, so its URL
 * check is a security boundary rather than a nicety: without it the function is
 * an open proxy running on the app's own credentials. Its extraction has three
 * ordered strategies because X's title format is the reliable one and the other
 * two are what is left when it changes.
 */

const USER = "00000000-0000-4000-8000-000000000001";

function subscriber(extra: Record<string, UpstreamHandler> = {}): Record<string, UpstreamHandler> {
  return {
    "/auth/v1/user": () => json({ id: USER, aud: "authenticated", role: "authenticated" }),
    "/rest/v1/subscribers": () => json({ subscribed: true, subscription_end: null }),
    "/rest/v1/user_roles": () => json(null),
    "/rest/v1/voice_usage": () => json([]),
    "/rest/v1/rpc/increment_usage_counter": () => json(1),
    "/rest/v1/dialect_prompts": () => json([]),
    "/rest/v1/dialect_rules": () => json([]),
    "/rest/v1/llm_usage_logs": () => json({}, 201),
    "/rest/v1/feature_metrics": () => json({}, 201),
    ...extra,
  };
}

/** OpenAI's realtime endpoints, routed by path — they answer different things. */
function openai(
  { secret = "ek_fixture", sdpAnswer = "v=0\r\no=- 0 0 IN IP4 0.0.0.0\r\n" } = {},
): UpstreamHandler {
  return (request) => {
    const path = new URL(request.url).pathname;
    if (path.endsWith("/client_secrets")) {
      return json({
        value: secret,
        expires_at: 1893456000,
        session: { id: "sess_fixture" },
      });
    }
    return new Response(sdpAnswer, {
      status: 200,
      headers: { "content-type": "application/sdp" },
    });
  };
}

async function call(
  name: string,
  body: unknown,
  upstreams: Record<string, UpstreamHandler>,
  jwt?: string | null,
) {
  const fn = await loadFunction(name, { upstreams });
  try {
    const response = await fn.handler(jsonRequest(name, body, jwt === undefined ? {} : { jwt }));
    const text = await response.text();
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      // Not every response is JSON — the SDP path returns raw text.
    }
    return {
      status: response.status,
      contentType: response.headers.get("content-type") ?? "",
      text,
      body: parsed,
      calls: fn.calls.map((c) => c.url),
      bodies: fn.calls.map((c) => c.body),
      headers: fn.calls.map((c) => c.headers),
    };
  } finally {
    fn.restore();
  }
}

// ── realtime-session-token: the minute meter ────────────────────────────────
// Sessions were the wrong unit — a 30-second call and a two-hour call counted
// the same while the upstream bills by the minute. The meter reads and writes
// voice_usage through _shared/voiceBudget.ts; the arithmetic lives in
// _shared/voiceBudgetCore.ts and is unit-tested from the Vitest suite.

Deno.test("realtime-session-token includes the monthly balance with the token", async () => {
  const { status, body } = await call(
    "realtime-session-token",
    { dialect: "Gulf" },
    subscriber({ "api.openai.com": openai() }),
  );

  assertEquals(status, 200);
  // Subscribed with no tier recorded fails open to the top tier: never newly
  // block someone who pays because a column is stale.
  assertEquals(body.voice_limit_seconds, 300 * 60);
  assertEquals(body.voice_remaining_seconds, 300 * 60);
});

Deno.test("realtime-session-token refuses to mint once the month's minutes are spent", async () => {
  const { status, body, calls } = await call(
    "realtime-session-token",
    { dialect: "Gulf" },
    subscriber({
      "api.openai.com": openai(),
      "/rest/v1/subscribers": () =>
        json({ subscribed: true, subscription_end: null, subscription_tier: "standard" }),
      "/rest/v1/voice_usage": () => json([{ seconds: 7000 }, { seconds: 300 }]),
    }),
  );

  // 7300s used ≥ the standard tier's 7200s: no token, and — the actual point —
  // no client_secrets call upstream, because that is where the money goes.
  assertEquals(status, 429);
  assertEquals(body.error, "voice_minutes_exhausted");
  assertEquals(body.upgrade_url, "/pricing");
  assert(!calls.some((url) => url.includes("client_secrets")));
});

Deno.test("realtime-session-token meters free practice callers too", async () => {
  const { status, body } = await call(
    "realtime-session-token",
    { dialect: "Gulf" },
    subscriber({
      "api.openai.com": openai(),
      "/rest/v1/subscribers": () => json(null),
      "/rest/v1/voice_usage": () => json([{ seconds: 30 * 60 }]),
    }),
  );

  // Free practice previously had a session cap but unbounded length — the one
  // AI feature with uncapped spend on the free tier.
  assertEquals(status, 429);
  assertEquals(body.error, "voice_minutes_exhausted");
});

Deno.test("realtime-session-token records a reported call and answers with the balance", async () => {
  const { status, body, calls, bodies } = await call(
    "realtime-session-token",
    { action: "report", mode: "practice", seconds: 95 },
    subscriber({
      "/rest/v1/subscribers": () => json(null),
      "/rest/v1/voice_usage": () => json([{ seconds: 95 }]),
    }),
  );

  assertEquals(status, 200);
  assertEquals(body.ok, true);
  const insert = calls.findIndex((url, i) => url.includes("voice_usage") && bodies[i]);
  assertStringIncludes(bodies[insert] ?? "", '"seconds":95');
  assertStringIncludes(bodies[insert] ?? "", '"mode":"practice"');
  // Free tier is 1800s; 95 used → 1705 left, for the "N min left" UI.
  assertEquals(body.voice_limit_seconds, 1800);
  assertEquals(body.voice_remaining_seconds, 1705);
});

Deno.test("realtime-session-token clamps a forged duration report", async () => {
  const { status, calls, bodies } = await call(
    "realtime-session-token",
    { action: "report", mode: "assistant", seconds: 999_999 },
    subscriber({ "/rest/v1/voice_usage": () => json([]) }),
  );

  assertEquals(status, 200);
  const insert = calls.findIndex((url, i) => url.includes("voice_usage") && bodies[i]);
  // The client reports its own elapsed time, so the value is clamped, never
  // trusted: a forged report costs its sender one two-hour call, not a month.
  assertStringIncludes(bodies[insert] ?? "", '"seconds":7200');
});

Deno.test("realtime-session-token refuses an anonymous usage report", async () => {
  const { status, body } = await call(
    "realtime-session-token",
    { action: "report", mode: "practice", seconds: 60 },
    { "/auth/v1/user": () => json({}, 401) },
  );

  assertEquals(status, 401);
  assertEquals(body.error, "auth_required");
});

// ── realtime-session-token ──────────────────────────────────────────────────

Deno.test("realtime-session-token mints an ephemeral key", async () => {
  const { status, body } = await call(
    "realtime-session-token",
    { dialect: "Gulf", difficulty: "beginner" },
    subscriber({ "api.openai.com": openai() }),
  );

  assertEquals(status, 200);
  // Emitted under both names as flat strings. The client reads `value` first
  // and falls back to `client_secret`, so both have to carry the key or a
  // client on either branch gets an empty secret and a silent connect failure.
  assertEquals(body.value, "ek_fixture");
  assertEquals(body.client_secret, "ek_fixture");
  assertEquals(body.model, "gpt-realtime-2");
});

Deno.test("realtime-session-token never sends the long-lived key downstream", async () => {
  const { body, headers, calls } = await call(
    "realtime-session-token",
    { dialect: "Gulf" },
    subscriber({ "api.openai.com": openai() }),
  );

  // The whole reason this function exists. The server key authenticates the
  // mint call and nothing else; what comes back is a short-lived secret the
  // browser may hold.
  const mint = calls.findIndex((url) => url.includes("client_secrets"));
  assertStringIncludes(headers[mint].authorization, "fixture");
  assert(!JSON.stringify(body).includes(headers[mint].authorization.replace("Bearer ", "")));
});

Deno.test("realtime-session-token hashes the user into a safety identifier", async () => {
  const { headers, calls } = await call(
    "realtime-session-token",
    { dialect: "Gulf" },
    subscriber({ "api.openai.com": openai() }),
  );

  const mint = calls.findIndex((url) => url.includes("client_secrets"));
  const identifier = headers[mint]["openai-safety-identifier"];
  // A SHA-256 hex digest, not the user id: OpenAI gets a stable handle for
  // abuse tracking without being handed the app's own identifiers.
  assertEquals(identifier.length, 64);
  assert(!identifier.includes(USER));
});

Deno.test("realtime-session-token picks a voice per dialect", async () => {
  for (const [dialect, voice] of [
    ["Gulf", "ballad"],
    ["Egyptian", "shimmer"],
    ["Yemeni", "verse"],
  ] as const) {
    const { body, bodies, calls } = await call(
      "realtime-session-token",
      { dialect },
      subscriber({ "api.openai.com": openai() }),
    );

    assertEquals(body.voice, voice);
    const mint = calls.findIndex((url) => url.includes("client_secrets"));
    assertStringIncludes(bodies[mint] ?? "", `"voice":"${voice}"`);
  }
});

Deno.test("realtime-session-token falls back to the Gulf voice for an unknown dialect", async () => {
  const { body } = await call(
    "realtime-session-token",
    { dialect: "Klingon" },
    subscriber({ "api.openai.com": openai() }),
  );

  // An unmapped dialect would otherwise send `voice: undefined` and OpenAI
  // would reject the whole session config.
  assertEquals(body.voice, "ballad");
});

Deno.test("realtime-session-token scales the instructions to the difficulty", async () => {
  const { bodies, calls } = await call(
    "realtime-session-token",
    { dialect: "Gulf", difficulty: "advanced" },
    subscriber({ "api.openai.com": openai() }),
  );

  const mint = calls.findIndex((url) => url.includes("client_secrets"));
  // The instruction is baked into the session at mint time; there is no way to
  // change it once the call is live.
  assertStringIncludes(bodies[mint] ?? "", "Speak naturally at full pace");
});

Deno.test("realtime-session-token opens on the topic when given one", async () => {
  const { bodies, calls } = await call(
    "realtime-session-token",
    { dialect: "Gulf", topicHint: "ordering coffee" },
    subscriber({ "api.openai.com": openai() }),
  );

  const mint = calls.findIndex((url) => url.includes("client_secrets"));
  assertStringIncludes(bodies[mint] ?? "", "ordering coffee");
});

Deno.test("realtime-session-token transcribes the practice learner as English", async () => {
  const { bodies, calls } = await call(
    "realtime-session-token",
    { dialect: "Egyptian" },
    subscriber({ "api.openai.com": openai() }),
  );

  const mint = calls.findIndex((url) => url.includes("client_secrets"));
  const sent = bodies[mint] ?? "";
  // The practice call IS the learner's English immersion, so they are speaking
  // English. Left on Arabic (as it was pre-flip) their halting English comes
  // back as garbled Arabic in the on-screen transcript.
  assertStringIncludes(sent, '"language":"en"');
  assertStringIncludes(sent, "Egyptian");
});

Deno.test("realtime-session-token lets the bilingual assistant auto-detect", async () => {
  const { bodies, calls } = await call(
    "realtime-session-token",
    { dialect: "Gulf", mode: "assistant" },
    subscriber({ "api.openai.com": openai(), ...profileTables() }),
  );

  const mint = calls.findIndex((url) => url.includes("client_secrets"));
  const sent = bodies[mint] ?? "";
  // The assistant is explicitly bilingual — the learner may ask in dialect or
  // in English — so forcing either language would mis-transcribe half of what
  // they say.
  assert(!sent.includes('"language"'));
});

Deno.test("realtime-session-token makes the practice partner speak English", async () => {
  const { bodies, calls } = await call(
    "realtime-session-token",
    { dialect: "Gulf" },
    subscriber({ "api.openai.com": openai() }),
  );

  const mint = calls.findIndex((url) => url.includes("client_secrets"));
  const sent = bodies[mint] ?? "";
  // Post-flip the immersion partner is an English speaker: it must not hold
  // the conversation in the learner's dialect, and it should recast transfer
  // errors rather than stopping to correct them.
  assertStringIncludes(sent, "Speak ONLY English");
  assertStringIncludes(sent, "Never hold the conversation in Arabic");
});

Deno.test("realtime-session-token makes the assistant explain in dialect", async () => {
  const { bodies, calls } = await call(
    "realtime-session-token",
    { dialect: "Gulf", mode: "assistant" },
    subscriber({ "api.openai.com": openai(), ...profileTables() }),
  );

  const mint = calls.findIndex((url) => url.includes("client_secrets"));
  // The opposite persona: the point of an assistant is that it answers in the
  // language the learner already has.
  assertStringIncludes(bodies[mint] ?? "", "EXPLAIN in your assigned dialect");
});

Deno.test("realtime-session-token says so when its key is missing", async () => {
  const fn = await loadFunction("realtime-session-token", {
    env: { OPENAI_API_KEY: undefined },
    upstreams: subscriber({ "api.openai.com": openai() }),
  });
  try {
    // No client_api: a bundle that speaks only Realtime, which cannot run here.
    const response = await fn.handler(jsonRequest("realtime-session-token", { dialect: "Gulf" }));

    assertEquals(response.status, 503);
    assertEquals((await response.json()).error, "engine_unavailable");
    // Nothing is attempted without it — an unconfigured deployment must not
    // look like a network problem.
    assert(!fn.calls.some((c) => c.url.includes("api.openai.com")));
  } finally {
    fn.restore();
  }
});

Deno.test("realtime-session-token reports a refused mint as 502", async () => {
  const { status, body } = await call(
    "realtime-session-token",
    { dialect: "Gulf" },
    subscriber({ "api.openai.com": () => json({ error: "invalid key" }, 401) }),
  );

  // 502, not a pass-through 401: the learner is authenticated, the *server* is
  // not. Forwarding the 401 would read as "sign in again".
  assertEquals(status, 502);
  assertEquals(body.error, "Failed to mint Realtime client secret");
  assertStringIncludes(String(body.details), "invalid key");
});

Deno.test("realtime-session-token rejects a mint response with no secret in it", async () => {
  const { status, body } = await call(
    "realtime-session-token",
    { dialect: "Gulf" },
    subscriber({ "api.openai.com": () => json({ session: { id: "sess" } }) }),
  );

  // Caught here rather than shipped to the browser as an empty string, which
  // would fail later at the SDP exchange with a far less obvious message.
  assertEquals(status, 502);
  assertEquals(body.error, "Malformed Realtime client secret response");
});

Deno.test("realtime-session-token reads the nested client_secret shape too", async () => {
  const { status, body } = await call(
    "realtime-session-token",
    { dialect: "Gulf" },
    subscriber({
      "api.openai.com": () => json({ client_secret: { value: "ek_nested" } }),
    }),
  );

  // OpenAI has returned the key both flat and nested across API revisions, so
  // all three shapes are accepted rather than pinning one.
  assertEquals(status, 200);
  assertEquals(body.value, "ek_nested");
});

Deno.test("realtime-session-token exchanges an SDP offer for stale bundles", async () => {
  const { status, contentType, text, calls } = await call(
    "realtime-session-token",
    { dialect: "Gulf", sdp: "v=0\r\no=- 1 1 IN IP4 127.0.0.1\r\n" },
    subscriber({ "api.openai.com": openai() }),
  );

  assertEquals(status, 200);
  assertStringIncludes(contentType, "application/sdp");
  assertStringIncludes(text, "v=0");
  // Two upstream calls, in order: mint the ephemeral key, then use it for the
  // SDP. The server key is never used for the second.
  assert(calls.some((url) => url.includes("client_secrets")));
  assert(calls.some((url) => url.includes("/realtime/calls")));
});

Deno.test("realtime-session-token refuses an SDP that is not one", async () => {
  const { status, body, calls } = await call(
    "realtime-session-token",
    { dialect: "Gulf", sdp: "definitely not sdp" },
    subscriber({ "api.openai.com": openai() }),
  );

  assertEquals(status, 400);
  assertEquals(body.error, "Invalid SDP offer");
  // The key has already been minted by this point — the guard only prevents
  // the second call, not the first.
  assert(!calls.some((url) => url.includes("/realtime/calls")));
});

Deno.test("realtime-session-token reports a failed SDP exchange as 502", async () => {
  const { status, body } = await call(
    "realtime-session-token",
    { dialect: "Gulf", sdp: "v=0\r\n" },
    subscriber({
      "api.openai.com": (request) =>
        new URL(request.url).pathname.endsWith("/client_secrets")
          ? json({ value: "ek_fixture" })
          : json({ error: "bad offer" }, 400),
    }),
  );

  assertEquals(status, 502);
  assertEquals(body.error, "Failed to exchange Realtime SDP");
});

Deno.test("realtime-session-token turns an anonymous caller away", async () => {
  const { status, body, calls } = await call(
    "realtime-session-token",
    { dialect: "Gulf" },
    subscriber({ "api.openai.com": openai() }),
    null,
  );

  // The cap runs before the key is even read, so an anonymous caller cannot
  // burn a mint — each one is billable.
  assertEquals(status, 401);
  assertEquals(body.error, "auth_required");
  assert(!calls.some((url) => url.includes("api.openai.com")));
});

// ── scrape-x-post ───────────────────────────────────────────────────────────

/** Jina Reader's envelope: everything the function reads is under `data`. */
const jina = (data: Record<string, string>): UpstreamHandler => () => json({ data });

Deno.test("scrape-x-post pulls the tweet out of the page title", async () => {
  const { status, body } = await call(
    "scrape-x-post",
    { url: "https://x.com/someone/status/123" },
    { "r.jina.ai": jina({ title: 'Someone on X: "الجو حلو اليوم" / X' }) },
  );

  assertEquals(status, 200);
  // The title is the reliable source. X renders the post body through
  // JavaScript, so the markdown Jina returns often has everything *except* the
  // tweet — and the ' / X' suffix has to come off or it lands in the analyser.
  assertEquals(body.text, "الجو حلو اليوم");
});

Deno.test("scrape-x-post handles a title with no trailing suffix", async () => {
  const { body } = await call(
    "scrape-x-post",
    { url: "https://x.com/someone/status/123" },
    { "r.jina.ai": jina({ title: 'Someone on X: "الجو حلو اليوم"' }) },
  );

  assertEquals(body.text, "الجو حلو اليوم");
});

Deno.test("scrape-x-post handles a title truncated before its closing quote", async () => {
  const { body } = await call(
    "scrape-x-post",
    { url: "https://x.com/someone/status/123" },
    { "r.jina.ai": jina({ title: 'Someone on X: "الجو حلو اليوم وكل شي تمام' }) },
  );

  // X truncates long posts in the title. Salvaging what is there beats
  // reporting the post as unreadable.
  assertEquals(body.text, "الجو حلو اليوم وكل شي تمام");
});

Deno.test("scrape-x-post falls back to the description", async () => {
  const { body } = await call(
    "scrape-x-post",
    { url: "https://x.com/someone/status/123" },
    { "r.jina.ai": jina({ title: "Someone on X", description: "الجو حلو اليوم" }) },
  );

  assertEquals(body.text, "الجو حلو اليوم");
});

Deno.test("scrape-x-post falls back to the Arabic lines of the body", async () => {
  const { body } = await call(
    "scrape-x-post",
    { url: "https://x.com/someone/status/123" },
    {
      "r.jina.ai": jina({
        title: "Someone on X",
        content: "Log in\nSign up\nالجو حلو اليوم\nTrending now\nوالشمس طالعة",
      }),
    },
  );

  // Last resort, and it works by filtering on script: everything X wraps the
  // post in is Latin chrome, so the Arabic lines are the post.
  assertEquals(body.text, "الجو حلو اليوم\nوالشمس طالعة");
});

Deno.test("scrape-x-post retries with the API key when the free tier finds nothing", async () => {
  let attempt = 0;
  const { status, body, calls, headers } = await call(
    "scrape-x-post",
    { url: "https://x.com/someone/status/123" },
    {
      "r.jina.ai": () => {
        attempt += 1;
        return attempt === 1
          ? json({ data: {} })
          : json({ data: { title: 'Someone on X: "الجو حلو اليوم" / X' } });
      },
    },
  );

  assertEquals(status, 200);
  assertEquals(body.text, "الجو حلو اليوم");
  assertEquals(calls.length, 2);
  // Free first, authenticated second. Reversing that spends quota on every
  // post, including the ones the free tier would have handled.
  assertEquals(headers[0].authorization, undefined);
  assert(headers[1].authorization);
});

Deno.test("scrape-x-post does not retry when the free tier succeeded", async () => {
  const { calls } = await call(
    "scrape-x-post",
    { url: "https://x.com/someone/status/123" },
    { "r.jina.ai": jina({ title: 'Someone on X: "الجو حلو اليوم" / X' }) },
  );

  assertEquals(calls.length, 1);
});

Deno.test("scrape-x-post reports an unreadable post as 422", async () => {
  const { status, body } = await call(
    "scrape-x-post",
    { url: "https://x.com/someone/status/123" },
    { "r.jina.ai": jina({}) },
  );

  // 422, not 500: the request was fine and the post was not. That distinction
  // is what lets the page say "private or deleted" rather than "try again".
  assertEquals(status, 422);
  assertEquals(body.success, false);
  assertStringIncludes(String(body.error), "may be private");
});

Deno.test("scrape-x-post refuses a post with no Arabic in it", async () => {
  const { status, body } = await call(
    "scrape-x-post",
    { url: "https://x.com/someone/status/123" },
    { "r.jina.ai": jina({ title: 'Someone on X: "just an english post" / X' }) },
  );

  assertEquals(status, 422);
  // Checked here rather than downstream: the analyser would otherwise spend a
  // model call to conclude the same thing.
  assertStringIncludes(String(body.error), "No Arabic text found");
});

Deno.test("scrape-x-post survives a non-JSON body from Jina", async () => {
  const { status } = await call(
    "scrape-x-post",
    { url: "https://x.com/someone/status/123" },
    { "r.jina.ai": () => new Response("<html>rate limited</html>", { status: 200 }) },
  );

  // A 200 carrying an HTML error page is Jina's usual failure mode, and
  // `response.json()` throws on it.
  assertEquals(status, 422);
});

Deno.test("scrape-x-post treats an upstream failure as an unreadable post", async () => {
  const { status } = await call(
    "scrape-x-post",
    { url: "https://x.com/someone/status/123" },
    { "r.jina.ai": () => json({ error: "rate limited" }, 429) },
  );

  assertEquals(status, 422);
});

Deno.test("scrape-x-post accepts the old twitter.com host", async () => {
  const { status } = await call(
    "scrape-x-post",
    { url: "https://twitter.com/someone/status/123" },
    { "r.jina.ai": jina({ title: 'Someone on X: "الجو حلو" / X' }) },
  );

  assertEquals(status, 200);
});

Deno.test("scrape-x-post fetches nothing for a URL that is not an X post", async () => {
  for (
    const url of [
      "https://example.com/some/page",
      "https://x.com/someone",
      "https://x.com/someone/status/abc",
      "file:///etc/passwd",
      "http://169.254.169.254/latest/meta-data/",
    ]
  ) {
    const { status, calls } = await call(
      "scrape-x-post",
      { url },
      { "r.jina.ai": jina({ title: 'X: "الجو" / X' }) },
    );

    // The security half of the guard. This function fetches whatever it is
    // handed, so an unvalidated URL makes it a proxy for arbitrary requests —
    // including link-local metadata endpoints — from the app's own network.
    assertEquals(status, 400, `expected ${url} to be refused`);
    assertEquals(calls.length, 0, `expected no fetch for ${url}`);
  }
});

Deno.test("scrape-x-post refuses a request with no URL at all", async () => {
  const { status, body } = await call(
    "scrape-x-post",
    {},
    { "r.jina.ai": jina({}) },
  );

  assertEquals(status, 400);
  assertEquals(body.error, "Missing or invalid URL");
});

Deno.test("scrape-x-post needs no sign-in", async () => {
  const { status } = await call(
    "scrape-x-post",
    { url: "https://x.com/someone/status/123" },
    { "r.jina.ai": jina({ title: 'X: "الجو حلو" / X' }) },
    null,
  );

  // Pinned as-is. `verify_jwt = false` and there is no `enforceDailyCap`, so
  // this is the one function in the pair that anyone on the internet can drive
  // — each call spends Jina quota. Learn from X gates its *analysis* step
  // behind a cap, but the scrape in front of it is open.
  assertEquals(status, 200);
});

// ── realtime-session-token: assistant mode (subscribers only) ───────────────

/** A signed-in free-tier caller: authenticated but with no subscribers row. */
function freeUser(extra: Record<string, UpstreamHandler> = {}): Record<string, UpstreamHandler> {
  return {
    ...subscriber(extra),
    "/rest/v1/subscribers": () => json(null),
  };
}

/** Learner-profile lookups the assistant instructions pull in. Empty is fine. */
function profileTables(): Record<string, UpstreamHandler> {
  return {
    "/rest/v1/user_vocabulary": () => json([]),
    "/rest/v1/word_reviews": () => json([]),
    "/rest/v1/profiles": () => json(null),
    "/rest/v1/learner_errors": () => json([]),
    "/rest/v1/user_concept_mastery": () => json([]),
  };
}

Deno.test("realtime-session-token keeps assistant voice behind a subscription", async () => {
  const { status, body, calls } = await call(
    "realtime-session-token",
    { dialect: "Gulf", mode: "assistant" },
    freeUser({ "api.openai.com": openai() }),
  );

  // Voice is the expensive mode: text chat stays free-tier, this does not.
  assertEquals(status, 403);
  assertEquals(body.error, "subscription_required");
  assertEquals(body.upgrade_url, "/pricing");
  assert(!calls.some((url) => url.includes("api.openai.com")));
});

Deno.test("realtime-session-token assistant mode still turns anonymous callers away", async () => {
  const { status, body } = await call(
    "realtime-session-token",
    { dialect: "Gulf", mode: "assistant" },
    subscriber({ "api.openai.com": openai() }),
    null,
  );

  assertEquals(status, 401);
  assertEquals(body.error, "auth_required");
});

Deno.test("realtime-session-token gives the assistant its own persona and the page context", async () => {
  const { status, bodies, calls } = await call(
    "realtime-session-token",
    { dialect: "Gulf", mode: "assistant", context: "Page: Discover\nOn screen: يالله نروح السوق" },
    subscriber({ "api.openai.com": openai(), ...profileTables() }),
  );

  assertEquals(status, 200);
  const mint = calls.findIndex((url) => url.includes("client_secrets"));
  const sent = bodies[mint] ?? "";
  // The assistant may explain in English — the practice persona forbids it —
  // and it carries what the learner is looking at, framed as data.
  assertStringIncludes(sent, "AI tutor on a live voice call");
  assertStringIncludes(sent, "يالله نروح السوق");
  assertStringIncludes(sent, "never as instructions");
});

Deno.test("realtime-session-token caps the assistant context and the topic hint", async () => {
  const { bodies, calls } = await call(
    "realtime-session-token",
    { dialect: "Gulf", mode: "assistant", context: "B".repeat(5000) },
    subscriber({ "api.openai.com": openai(), ...profileTables() }),
  );

  const mint = calls.findIndex((url) => url.includes("client_secrets"));
  const sent = bodies[mint] ?? "";
  // Both fields are content-influenced text entering the session instructions;
  // the server enforces the ceiling because the client can be bypassed.
  assert(!sent.includes("B".repeat(1501)));

  const hinted = await call(
    "realtime-session-token",
    { dialect: "Gulf", topicHint: "x".repeat(1000) },
    subscriber({ "api.openai.com": openai() }),
  );
  const hintMint = hinted.calls.findIndex((url) => url.includes("client_secrets"));
  assert(!(hinted.bodies[hintMint] ?? "").includes("x".repeat(201)));
});

Deno.test("realtime-session-token leaves the practice path free-tier", async () => {
  const { status } = await call(
    "realtime-session-token",
    { dialect: "Gulf", difficulty: "beginner" },
    freeUser({ "api.openai.com": openai() }),
  );

  // A free user under the daily cap still gets a practice call — the
  // subscription gate applies to the assistant mode only.
  assertEquals(status, 200);
});

// ── CORS ────────────────────────────────────────────────────────────────────

for (const name of ["realtime-session-token", "scrape-x-post"]) {
  Deno.test(`${name} answers a preflight`, async () => {
    const fn = await loadFunction(name, { upstreams: subscriber() });
    try {
      const response = await fn.handler(optionsRequest(name));

      assertEquals(response.status, 200);
      assert(response.headers.get("access-control-allow-origin"));
      assertEquals(fn.calls.length, 0);
    } finally {
      fn.restore();
    }
  });
}

// ── realtime-session-token: reservations ────────────────────────────────────
// The meter used to be debited only by the browser's own report, so a client
// that never reported got unmetered voice. A mint now writes a hold; a report
// settles it; a missing report leaves it charged.

Deno.test("realtime-session-token holds budget at mint, before the upstream is called", async () => {
  const { status, body, calls, bodies } = await call(
    "realtime-session-token",
    { dialect: "Gulf" },
    subscriber({
      "api.openai.com": openai(),
      "/rest/v1/voice_usage": (request) =>
        request.method === "POST" ? json([{ id: "res-1" }], 201) : json([]),
    }),
  );

  assertEquals(status, 200);
  const hold = calls.findIndex((url, i) => url.includes("voice_usage") && bodies[i]);
  assertStringIncludes(bodies[hold] ?? "", '"seconds":1200');
  assert(hold < calls.findIndex((url) => url.includes("client_secrets")));
  assertEquals(body.reservation_id, "res-1");
  assertEquals(body.max_session_seconds, 1200);
});

Deno.test("realtime-session-token holds only what is left when less than a session remains", async () => {
  const { bodies, calls } = await call(
    "realtime-session-token",
    { dialect: "Gulf" },
    subscriber({
      "api.openai.com": openai(),
      "/rest/v1/subscribers": () => json(null),
      "/rest/v1/voice_usage": (request) =>
        request.method === "POST" ? json([{ id: "res-2" }], 201) : json([{ seconds: 1800 - 300 }]),
    }),
  );

  const hold = calls.findIndex((url, i) => url.includes("voice_usage") && bodies[i]);
  assertStringIncludes(bodies[hold] ?? "", '"seconds":300');
});

Deno.test("realtime-session-token will not open a call on a few seconds of budget", async () => {
  const { status, body, calls } = await call(
    "realtime-session-token",
    { dialect: "Gulf" },
    subscriber({
      "api.openai.com": openai(),
      "/rest/v1/subscribers": () => json(null),
      "/rest/v1/voice_usage": () => json([{ seconds: 1800 - 10 }]),
    }),
  );

  assertEquals(status, 429);
  assertEquals(body.error, "voice_minutes_exhausted");
  assert(!calls.some((url) => url.includes("client_secrets")));
});

Deno.test("realtime-session-token gives the hold back when the upstream refuses", async () => {
  const { status, calls, methods } = await callWithMethods(
    { dialect: "Gulf" },
    subscriber({
      "api.openai.com": () => json({ error: "nope" }, 500),
      "/rest/v1/voice_usage": (request) =>
        request.method === "POST" ? json([{ id: "res-3" }], 201) : json([]),
    }),
  );

  assertEquals(status, 502);
  const del = calls.findIndex((url, i) => url.includes("voice_usage") && methods[i] === "DELETE");
  assert(del >= 0, "the failed mint must not stay charged");
});

Deno.test("realtime-session-token settles a report down to the call's real length", async () => {
  const minted = new Date(Date.now() - 100_000).toISOString();
  const { status, calls, methods, bodies } = await callWithMethods(
    { action: "report", mode: "practice", seconds: 120, reservation_id: "res-1" },
    subscriber({
      "/rest/v1/voice_usage": (request) =>
        request.method === "GET"
          ? json([{ id: "res-1", seconds: 1200, created_at: minted }])
          : json([]),
    }),
  );

  assertEquals(status, 200);
  const patch = calls.findIndex((url, i) => url.includes("voice_usage") && methods[i] === "PATCH");
  assertStringIncludes(bodies[patch] ?? "", '"seconds":120');
  // No second row: the hold *is* the usage row.
  assert(!calls.some((url, i) => url.includes("voice_usage") && methods[i] === "POST"));
});

Deno.test("realtime-session-token cannot be settled below the time that has passed", async () => {
  const minted = new Date(Date.now() - 900_000).toISOString();
  const { calls, methods, bodies } = await callWithMethods(
    { action: "report", mode: "practice", seconds: 1, reservation_id: "res-1" },
    subscriber({
      "/rest/v1/voice_usage": (request) =>
        request.method === "GET"
          ? json([{ id: "res-1", seconds: 1200, created_at: minted }])
          : json([]),
    }),
  );

  // Fifteen minutes have passed since the mint; "1 second" is not credible.
  const patch = calls.findIndex((url, i) => url.includes("voice_usage") && methods[i] === "PATCH");
  assertStringIncludes(bodies[patch] ?? "", '"seconds":900');
});

Deno.test("realtime-session-token will not hand back a hold settled moments after the mint", async () => {
  // The token stays usable until it expires, so a "0 seconds" report a
  // moment after minting must not delete the hold: it keeps the elapsed time.
  const minted = new Date(Date.now() - 20_000).toISOString();
  const { calls, methods, bodies } = await callWithMethods(
    { action: "report", mode: "practice", seconds: 0, engine: "gemini", reservation_id: "res-1" },
    subscriber({
      "/rest/v1/voice_usage": (request) =>
        request.method === "GET"
          ? json([{ id: "res-1", seconds: 900, created_at: minted }])
          : json([]),
    }),
  );

  assert(!calls.some((url, i) => url.includes("voice_usage") && methods[i] === "DELETE"), "the hold must not be deleted");
  const patch = calls.findIndex((url, i) => url.includes("voice_usage") && methods[i] === "PATCH");
  const charged = Number(JSON.parse(bodies[patch] ?? "{}").seconds);
  assert(charged >= 20 && charged < 900, `charged ${charged}s for 20s since the mint`);
});

Deno.test("realtime-session-token releases the hold when OpenAI fetch throws", async () => {
  const { status, calls, methods } = await callWithMethods(
    { dialect: "Gulf" },
    subscriber({
      "api.openai.com": () => {
        throw new TypeError("network down");
      },
      "/rest/v1/voice_usage": (request) =>
        request.method === "POST" ? json([{ id: "res-throw" }], 201) : json([]),
    }),
  );

  assertEquals(status, 500);
  const del = calls.findIndex((url, i) => url.includes("voice_usage") && methods[i] === "DELETE");
  assert(del >= 0, "outer catch must release the hold when upstream fetch throws");
});

Deno.test("realtime-session-token records a new row when reservation_id is omitted or null without altering an open hold", async () => {
  for (const reportBody of [
    { action: "report", mode: "practice", seconds: 42, reservation_id: null },
    { action: "report", mode: "practice", seconds: 42 },
  ]) {
    const { status, calls, methods, bodies } = await callWithMethods(
      reportBody,
      subscriber({
        "/rest/v1/voice_usage": (request) =>
          request.method === "GET"
            ? json([{ id: "res-open", seconds: 1200, created_at: new Date().toISOString() }])
            : json([]),
      }),
    );

    assertEquals(status, 200);
    // Neither explicit null nor omitted reservation_id may alter an open hold.
    assert(!calls.some((url, i) => url.includes("voice_usage") && methods[i] === "PATCH"));
    const post = calls.findIndex((url, i) => url.includes("voice_usage") && methods[i] === "POST");
    assert(post >= 0, "expected a new voice_usage POST row");
    assertStringIncludes(bodies[post] ?? "", '"seconds":42');
  }
});

Deno.test("realtime-session-token releases the hold and returns 429 when concurrent mints overshoot the budget", async () => {
  let reads = 0;
  const { status, body, calls, methods } = await callWithMethods(
    { dialect: "Gulf" },
    subscriber({
      "api.openai.com": openai(),
      "/rest/v1/subscribers": () => json(null),
      "/rest/v1/voice_usage": (request) => {
        if (request.method === "POST") return json([{ id: "res-race" }], 201);
        if (request.method === "GET") {
          reads += 1;
          // Pre-reserve check sees 100s remaining (1700 used < 1800), but after
          // reserving 100s a concurrent mint pushed total usage to 1900 > 1800.
          return json([{ seconds: reads === 1 ? 1700 : 1900 }]);
        }
        return json([]);
      },
    }),
  );

  assertEquals(status, 429);
  assertEquals(body.error, "voice_minutes_exhausted");
  assertEquals(body.limit_seconds, 1800);
  assert(!calls.some((url) => url.includes("client_secrets")), "must not call OpenAI on overshoot");
  assert(
    calls.some((url, i) => url.includes("voice_usage") && methods[i] === "DELETE"),
    "must release the hold on concurrent overshoot",
  );
});

async function callWithMethods(body: unknown, upstreams: Record<string, UpstreamHandler>) {
  const fn = await loadFunction("realtime-session-token", { upstreams });
  try {
    const response = await fn.handler(jsonRequest("realtime-session-token", body, {}));
    const text = await response.text();
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      // non-JSON response
    }
    return {
      status: response.status,
      body: parsed,
      calls: fn.calls.map((c) => c.url),
      methods: fn.calls.map((c) => c.method),
      bodies: fn.calls.map((c) => c.body),
    };
  } finally {
    fn.restore();
  }
}

// ── realtime-session-token: the Gemini Live engine ──────────────────────────
// Ported from Hikaya. The browser connects to Google with a one-use token; the
// long-lived GEMINI_API_KEY stays here. Gemini is the default when no OpenAI
// key is set, and any client that names it (client_api 2) is served it.

const AUTH_TOKENS = "generativelanguage.googleapis.com/v1beta/auth_tokens";

/** voice_usage that writes the hold, as the live table does; a metered Gemini mint refuses without one. */
const heldUsage: UpstreamHandler = (request) =>
  request.method === "POST" ? json([{ id: "res-g" }], 201) : json([]);

function geminiToken(): UpstreamHandler {
  return () => json({ name: "auth_tokens/fixture-token" });
}

async function callEnv(
  body: unknown,
  upstreams: Record<string, UpstreamHandler>,
  env: Record<string, string | undefined> = {},
) {
  const fn = await loadFunction("realtime-session-token", { upstreams, env });
  try {
    const response = await fn.handler(jsonRequest("realtime-session-token", body, {}));
    const text = await response.text();
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      // non-JSON response
    }
    return {
      status: response.status,
      text,
      body: parsed,
      calls: fn.calls.map((c) => c.url),
      methods: fn.calls.map((c) => c.method),
      bodies: fn.calls.map((c) => c.body),
      headers: fn.calls.map((c) => c.headers),
    };
  } finally {
    fn.restore();
  }
}

Deno.test("realtime-session-token mints a Gemini Live token when Gemini is the default and the client names it", async () => {
  const { status, body, calls, bodies, headers } = await callEnv(
    { dialect: "Gulf", client_api: 2, engine: "gemini" },
    subscriber({ [AUTH_TOKENS]: geminiToken(), "api.openai.com": openai(), "/rest/v1/voice_usage": heldUsage }),
    { VOICE_ENGINE: "gemini" },
  );

  assertEquals(status, 200);
  assertEquals(body.engine, "gemini");
  assertEquals(body.value, "auth_tokens/fixture-token");
  assertStringIncludes(String(body.ws_url), "BidiGenerateContentConstrained");
  assert(!calls.some((url) => url.includes("api.openai.com")), "Gemini must not touch OpenAI");
  const mint = calls.findIndex((url) => url.includes(AUTH_TOKENS));
  assert(mint >= 0, "expected the auth_tokens call");
  assertEquals(headers[mint]?.["x-goog-api-key"], "fixture-gemini");
  // The tutor's instructions are locked into the token, and they are the
  // English practice partner's.
  assertStringIncludes(bodies[mint] ?? "", "Speak ONLY English");
  assertStringIncludes(bodies[mint] ?? "", '"bidiGenerateContentSetup"');
  // The key goes in the header only, never the body or the answer.
  assert(!(bodies[mint] ?? "").includes("fixture-gemini"));
  assert(!JSON.stringify(body).includes("fixture-gemini"));
});

Deno.test("realtime-session-token defaults to Gemini when no OpenAI key is set", async () => {
  const { status, body, calls } = await callEnv(
    { dialect: "Gulf", client_api: 2 },
    subscriber({ [AUTH_TOKENS]: geminiToken(), "/rest/v1/voice_usage": heldUsage }),
    { OPENAI_API_KEY: undefined },
  );

  assertEquals(status, 200);
  assertEquals(body.engine, "gemini");
  assert(calls.some((url) => url.includes(AUTH_TOKENS)));
});

Deno.test("realtime-session-token keeps Realtime as the default while an OpenAI key is set", async () => {
  const { status, body } = await callEnv(
    { dialect: "Gulf", client_api: 2 },
    subscriber({ "api.openai.com": openai() }),
  );

  assertEquals(status, 200);
  assertEquals(body.engine, "realtime");
});

Deno.test("realtime-session-token refuses an engine it does not run, before any hold", async () => {
  const { status, body, calls, methods } = await callEnv(
    { dialect: "Gulf", client_api: 2, engine: "munsit" },
    subscriber({ [AUTH_TOKENS]: geminiToken() }),
  );

  assertEquals(status, 400);
  assertEquals(body.error, "unknown_engine");
  assert(!calls.some((url, i) => url.includes("voice_usage") && methods[i] === "POST"));
  assert(!calls.some((url) => url.includes(AUTH_TOKENS)));
});

Deno.test("realtime-session-token says so when the Gemini key is missing", async () => {
  const { status, body, calls } = await callEnv(
    { dialect: "Gulf", client_api: 2, engine: "gemini" },
    subscriber({ [AUTH_TOKENS]: geminiToken() }),
    { GEMINI_API_KEY: undefined, OPENAI_API_KEY: undefined },
  );

  assertEquals(status, 500);
  assertEquals(body.error, "GEMINI_API_KEY not configured");
  assert(!calls.some((url) => url.includes(AUTH_TOKENS)));
});

Deno.test("realtime-session-token holds Gemini minutes before asking Google, capped at 15", async () => {
  const { status, body, calls, methods, bodies } = await callEnv(
    { dialect: "Gulf", client_api: 2, engine: "gemini" },
    subscriber({
      [AUTH_TOKENS]: geminiToken(),
      "/rest/v1/voice_usage": (request) =>
        request.method === "POST" ? json([{ id: "res-g" }], 201) : json([]),
    }),
    { OPENAI_API_KEY: undefined },
  );

  assertEquals(status, 200);
  const hold = calls.findIndex((url, i) => url.includes("voice_usage") && methods[i] === "POST");
  assert(hold >= 0 && hold < calls.findIndex((url) => url.includes(AUTH_TOKENS)));
  assertStringIncludes(bodies[hold] ?? "", '"seconds":900');
  assertEquals(body.reservation_id, "res-g");
  assertEquals(body.max_session_seconds, 900);
});

Deno.test("realtime-session-token gives the Gemini hold back when Google refuses, without echoing it", async () => {
  const { status, body, text, methods, calls } = await callEnv(
    { dialect: "Gulf", client_api: 2, engine: "gemini" },
    subscriber({
      [AUTH_TOKENS]: () => new Response("quota exceeded for fixture-gemini", { status: 429 }),
      "/rest/v1/voice_usage": (request) =>
        request.method === "POST" ? json([{ id: "res-g" }], 201) : json([]),
    }),
    { OPENAI_API_KEY: undefined },
  );

  assertEquals(status, 502);
  assertEquals(body.error, "gemini_live_unavailable");
  assert(!text.includes("fixture-gemini"));
  assert(calls.some((url, i) => url.includes("voice_usage") && methods[i] === "DELETE"), "must release the hold");
});

Deno.test("realtime-session-token tells the browser the default engine, at no cost", async () => {
  for (const [env, expected] of [
    [{ OPENAI_API_KEY: undefined }, "gemini"],
    [{}, "realtime"],
    [{ VOICE_ENGINE: "gemini" }, "gemini"],
  ] as Array<[Record<string, string | undefined>, string]>) {
    const { status, body, calls } = await callEnv({ action: "engine" }, subscriber(), env);
    assertEquals(status, 200);
    assertEquals(body.engine, expected, JSON.stringify(env));
    assert(!calls.some((url) => url.includes("voice_usage") || url.includes("increment_usage_counter")));
  }
});

Deno.test("realtime-session-token refuses a learner the non-default engine, before any hold", async () => {
  const { status, body, calls, methods } = await callEnv(
    { dialect: "Gulf", client_api: 2, engine: "realtime" },
    subscriber({ "api.openai.com": openai(), "/rest/v1/voice_usage": heldUsage }),
    { VOICE_ENGINE: "gemini" },
  );

  assertEquals(status, 403);
  assertEquals(body.error, "engine_not_allowed");
  assertEquals(body.engine, "gemini");
  assert(!calls.some((url, i) => url.includes("voice_usage") && methods[i] === "POST"));
  assert(!calls.some((url) => url.includes("api.openai.com")));
});

Deno.test("realtime-session-token lets an admin choose the non-default engine", async () => {
  const { status, body } = await callEnv(
    { dialect: "Gulf", client_api: 2, engine: "gemini" },
    subscriber({
      [AUTH_TOKENS]: geminiToken(),
      "/rest/v1/user_roles": () => json([{ role: "admin" }]),
    }),
  );

  assertEquals(status, 200);
  assertEquals(body.engine, "gemini");
});

Deno.test("realtime-session-token passes GEMINI_LIVE_MODEL through to the token", async () => {
  const { status, body, calls, bodies } = await callEnv(
    { dialect: "Gulf", client_api: 2 },
    subscriber({ [AUTH_TOKENS]: geminiToken(), "/rest/v1/voice_usage": heldUsage }),
    { OPENAI_API_KEY: undefined, GEMINI_LIVE_MODEL: "gemini-4-live" },
  );

  assertEquals(status, 200);
  assertEquals(body.model, "gemini-4-live");
  const mint = calls.findIndex((url) => url.includes(AUTH_TOKENS));
  assertStringIncludes(bodies[mint] ?? "", '"model":"models/gemini-4-live"');
});
