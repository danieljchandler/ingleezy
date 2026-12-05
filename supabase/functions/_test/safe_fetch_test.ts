import { assert, assertEquals, assertRejects } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  assertPublicHttpUrl,
  assertResolvesPublic,
  BlockedUrlError,
  isInternalHostname,
  isOwnStorageUrl,
  isPublicHttpUrl,
  readBodyCapped,
  ResponseTooLargeError,
  safeFetch,
  setDnsResolver,
} from "../_shared/safeFetch.ts";

/**
 * The SSRF guard in front of `download-media` and the transcribers.
 *
 * `download-media` fetches a URL the caller chose and hands the bytes back
 * base64-encoded, so a hole here is an exfiltration primitive rather than a
 * blind probe. Two properties are worth pinning: the address rules, and that
 * they are re-applied on every redirect hop — a public URL that 302s to
 * link-local defeats a first-hop-only check on its own.
 */

Deno.test("isInternalHostname refuses loopback, private and link-local addresses", () => {
  for (
    const host of [
      "127.0.0.1",
      "127.13.2.9",
      "10.0.0.7",
      "172.16.5.5",
      "172.31.255.255",
      "192.168.1.1",
      "169.254.169.254", // cloud instance metadata — the one that matters most
      "0.0.0.0",
      "100.64.0.1",
      "localhost",
      "foo.local",
      "svc.internal",
      "metadata.google.internal",
      "::1",
      "[::1]",
      "fe80::1",
      "fd00::1",
      "::ffff:127.0.0.1",
      "2130706433", // decimal spelling of 127.0.0.1
      "0x7f000001",
    ]
  ) {
    assert(isInternalHostname(host), `${host} should be treated as internal`);
  }
});

Deno.test("isInternalHostname allows ordinary public hosts", () => {
  for (const host of ["ingleezy.app", "www.youtube.com", "cdn.test", "8.8.8.8", "172.32.0.1", "192.169.0.1"]) {
    assertEquals(isInternalHostname(host), false, `${host} should be allowed`);
  }
});

Deno.test("assertPublicHttpUrl rejects non-http schemes", () => {
  for (const url of ["file:///etc/passwd", "gopher://example.com", "data:text/plain,hi"]) {
    assertEquals(isPublicHttpUrl(url), false, url);
  }
});

Deno.test("assertPublicHttpUrl accepts a public https URL and returns it parsed", () => {
  const parsed = assertPublicHttpUrl("https://cdn.test/clip.mp3?x=1");
  assertEquals(parsed.hostname, "cdn.test");
  assertEquals(parsed.pathname, "/clip.mp3");
});

Deno.test("assertPublicHttpUrl throws BlockedUrlError for metadata addresses", () => {
  let thrown: unknown;
  try {
    assertPublicHttpUrl("http://169.254.169.254/latest/meta-data/");
  } catch (e) {
    thrown = e;
  }
  assert(thrown instanceof BlockedUrlError);
});

/** Swap global fetch for the duration of one test. */
async function withFetch(
  handler: (url: string) => Response,
  run: () => Promise<void>,
): Promise<void> {
  const original = globalThis.fetch;
  setDnsResolver((_host, type) => Promise.resolve(type === "A" ? ["93.184.216.34"] : []));
  globalThis.fetch = ((input: string | URL | Request) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    return Promise.resolve(handler(url));
  }) as typeof fetch;
  try {
    await run();
  } finally {
    globalThis.fetch = original;
    setDnsResolver(null);
  }
}

Deno.test("safeFetch follows a public redirect and reports the final URL", async () => {
  await withFetch(
    (url) =>
      url === "https://cdn.test/a"
        ? new Response(null, { status: 302, headers: { location: "https://cdn.test/b" } })
        : new Response("bytes", { status: 200 }),
    async () => {
      const { response, finalUrl } = await safeFetch("https://cdn.test/a");
      assertEquals(response.status, 200);
      assertEquals(finalUrl, "https://cdn.test/b");
    },
  );
});

Deno.test("safeFetch refuses a redirect into link-local space", async () => {
  await withFetch(
    () =>
      new Response(null, {
        status: 302,
        headers: { location: "http://169.254.169.254/latest/meta-data/" },
      }),
    async () => {
      await assertRejects(
        () => safeFetch("https://cdn.test/a"),
        BlockedUrlError,
      );
    },
  );
});

Deno.test("safeFetch gives up rather than looping forever", async () => {
  await withFetch(
    () => new Response(null, { status: 302, headers: { location: "https://cdn.test/next" } }),
    async () => {
      await assertRejects(() => safeFetch("https://cdn.test/a", {}, 2), BlockedUrlError, "Too many redirects");
    },
  );
});

/** What a request actually reaches: the hostname after the URL parser has normalised it. */
const viaParser = (raw: string) => new URL(raw).hostname;

Deno.test("URL-parsed IPv6 spellings of internal addresses are refused", () => {
  for (
    const raw of [
      "http://[::ffff:169.254.169.254]/", // parser rewrites to [::ffff:a9fe:a9fe]
      "http://[::ffff:127.0.0.1]/",
      "http://[::7f00:1]/", // IPv4-compatible loopback
      "http://[::a9fe:a9fe]/",
      "http://[64:ff9b::a9fe:a9fe]/", // NAT64 to metadata
      "http://[64:ff9b::7f00:1]/",
      "http://[2002:a9fe:a9fe::1]/", // 6to4 embedding 169.254.169.254
      "http://[2002:7f00:1::]/",
      "http://[fec0::1]/", // site-local
      "http://[fe80::1]/",
      "http://[fd12:3456::1]/",
      "http://[ff02::1]/",
      "http://[::]/",
      "http://[::1]/",
      "http://localhost./",
      "http://metadata.google.internal./",
      "http://127.0.0.1./",
    ]
  ) {
    assert(isInternalHostname(viaParser(raw)), `${raw} -> ${viaParser(raw)} should be internal`);
    assertEquals(isPublicHttpUrl(raw), false, raw);
  }
});

Deno.test("URL-parsed IPv6 addresses that embed a public IPv4 are allowed", () => {
  for (const raw of ["http://[::ffff:8.8.8.8]/", "http://[64:ff9b::808:808]/", "http://[2002:808:808::1]/", "http://[2606:4700::1111]/"]) {
    assertEquals(isInternalHostname(viaParser(raw)), false, raw);
  }
});

Deno.test("safeFetch refuses a name that resolves to a private address", async () => {
  await withFetch(
    () => new Response("secret", { status: 200 }),
    async () => {
      setDnsResolver((_h, type) => Promise.resolve(type === "A" ? ["169.254.169.254"] : []));
      await assertRejects(() => safeFetch("https://169.254.169.254.nip.io/x"), BlockedUrlError);
      setDnsResolver((_h, type) => Promise.resolve(type === "A" ? ["93.184.216.34"] : ["::ffff:a9fe:a9fe"]));
      await assertRejects(() => safeFetch("https://mixed.test/x"), BlockedUrlError);
    },
  );
});

Deno.test("safeFetch refuses a name that does not resolve at all", async () => {
  await withFetch(
    () => new Response("x", { status: 200 }),
    async () => {
      setDnsResolver(() => Promise.reject(new Error("NXDOMAIN")));
      await assertRejects(() => safeFetch("https://nowhere.test/x"), BlockedUrlError);
    },
  );
});

Deno.test("safeFetch re-resolves on a redirect hop", async () => {
  await withFetch(
    (url) =>
      url === "https://cdn.test/a"
        ? new Response(null, { status: 302, headers: { location: "https://rebind.test/b" } })
        : new Response("bytes", { status: 200 }),
    async () => {
      setDnsResolver((host, type) =>
        Promise.resolve(type !== "A" ? [] : host === "rebind.test" ? ["10.0.0.5"] : ["93.184.216.34"])
      );
      await assertRejects(() => safeFetch("https://cdn.test/a"), BlockedUrlError);
    },
  );
});

Deno.test("isOwnStorageUrl accepts only this project's storage over https", () => {
  const keys = ["SUPABASE_URL", "R2_PUBLIC_BASE_URL", "R2_ACCOUNT_ID"];
  const saved = keys.map((k) => Deno.env.get(k));
  Deno.env.set("SUPABASE_URL", "https://proj.supabase.co");
  Deno.env.set("R2_PUBLIC_BASE_URL", "https://media.example.org/base");
  Deno.env.set("R2_ACCOUNT_ID", "acct123");
  try {
    for (
      const ok of [
        "https://proj.supabase.co/storage/v1/object/public/tutor-audio-clips/u/a.mp3",
        "https://proj.supabase.co/storage/v1/object/sign/video-audio/a.mp3?token=t",
        "https://media.example.org/base/video-audio/a.mp3",
        "https://bucket.acct123.r2.cloudflarestorage.com/a.mp3?X-Amz-Signature=s",
      ]
    ) assert(isOwnStorageUrl(ok), ok);
    for (
      const bad of [
        "http://proj.supabase.co/storage/v1/object/public/a.mp3",
        "https://proj.supabase.co/rest/v1/profiles",
        "https://proj.supabase.co/storage/v1/object/../../rest/v1/profiles",
        "https://proj.supabase.co.evil.test/storage/v1/object/public/a.mp3",
        "https://proj.supabase.co@evil.test/storage/v1/object/public/a.mp3",
        "https://proj.supabase.co:8443/storage/v1/object/public/a.mp3",
        "https://media.example.org/other/a.mp3",
        "https://evilacct123.r2.cloudflarestorage.com/a.mp3",
        "https://169.254.169.254/latest/meta-data/",
        "not a url",
      ]
    ) assertEquals(isOwnStorageUrl(bad), false, bad);
  } finally {
    keys.forEach((k, i) => (saved[i] === undefined ? Deno.env.delete(k) : Deno.env.set(k, saved[i]!)));
  }
});

Deno.test("readBodyCapped refuses by Content-Length and while streaming", async () => {
  await assertRejects(
    () => readBodyCapped(new Response("x", { headers: { "content-length": "100" } }), 10),
    ResponseTooLargeError,
  );
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(new Uint8Array(8));
      c.enqueue(new Uint8Array(8));
      c.close();
    },
  });
  await assertRejects(() => readBodyCapped(new Response(stream), 10), ResponseTooLargeError);
  assertEquals((await readBodyCapped(new Response(new Uint8Array(5)), 10)).byteLength, 5);
});

Deno.test("assertResolvesPublic refuses a name that resolves to a private address", async () => {
  setDnsResolver((_host, type) => Promise.resolve(type === "A" ? ["169.254.169.254"] : []));
  try {
    await assertRejects(() => assertResolvesPublic("metadata.nip.test"), BlockedUrlError);
  } finally {
    setDnsResolver(null);
  }
});

Deno.test("assertResolvesPublic fails closed when a name does not resolve", async () => {
  const notFound = Object.assign(new Error("no such host"), { name: "NotFound" });
  setDnsResolver(() => Promise.reject(notFound));
  try {
    await assertRejects(() => assertResolvesPublic("nowhere.test"), BlockedUrlError);
  } finally {
    setDnsResolver(null);
  }
});

Deno.test("assertResolvesPublic degrades to hostname checks when the runtime has no DNS API", async () => {
  setDnsResolver(() => {
    throw new TypeError("Deno.resolveDns is not a function");
  });
  try {
    await assertResolvesPublic("cdn.test"); // does not throw
  } finally {
    setDnsResolver(null);
  }
});
