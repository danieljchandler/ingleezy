/**
 * Outbound fetch for URLs a caller chose.
 *
 * `download-media` takes a URL from the request body and fetches it. That is
 * the feature — a learner pastes a link to a clip — so the URL cannot simply be
 * allow-listed to a fixed host. What it must not become is a way to reach
 * things only the edge runtime can reach, and to read the answer: the caller
 * gets the response body back base64-encoded, so an SSRF here is an exfiltration
 * primitive, not just a blind probe.
 *
 * Two rules, and both are needed:
 *
 *   1. The destination must not be a private, loopback, link-local or
 *      otherwise internal address. Link-local (169.254.0.0/16) is the one that
 *      matters most — that is where cloud instance metadata lives.
 *   2. Every redirect hop is checked again. A public URL that 302s to
 *      `http://169.254.169.254/` defeats rule 1 on its own, so redirects are
 *      followed by hand rather than by the runtime.
 *
 * A name that resolves to a private address (169.254.169.254.nip.io) is caught
 * by resolving A and AAAA before every hop and refusing if any answer is
 * internal, or if nothing resolves. What this still does not stop is DNS
 * rebinding between that lookup and the connection: the edge runtime's `fetch`
 * gives no way to pin the connection to the resolved address.
 */

/** Hostnames that never name something on the public internet. */
const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata",
  "metadata.google.internal",
  "instance-data",
]);

/** Suffixes reserved for internal naming. */
const BLOCKED_SUFFIXES = [".localhost", ".local", ".internal", ".home.arpa"];

function parseIPv4(host: string): number[] | null {
  const parts = host.split(".");
  if (parts.length !== 4) return null;
  const octets: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n > 255) return null;
    octets.push(n);
  }
  return octets;
}

function isPrivateIPv4(octets: number[]): boolean {
  const [a, b] = octets;
  if (a === 0) return true;                        // 0.0.0.0/8 "this network"
  if (a === 10) return true;                       // private
  if (a === 127) return true;                      // loopback
  if (a === 169 && b === 254) return true;         // link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // private
  if (a === 192 && b === 168) return true;         // private
  if (a === 192 && b === 0) return true;           // IETF protocol assignments
  if (a === 100 && b >= 64 && b <= 127) return true; // carrier-grade NAT
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
  if (a >= 224) return true;                       // multicast + reserved + broadcast
  return false;
}

/**
 * Parse an IPv6 literal (no brackets) into its 16 bytes. Handles `::`
 * compression and an embedded dotted quad in the last 32 bits. Returns null
 * when the text is not a well-formed address.
 */
export function parseIPv6(text: string): number[] | null {
  let h = text.toLowerCase();
  if (!/^[0-9a-f:.]+$/.test(h)) return null;
  let tail: number[] = [];
  // Embedded dotted quad: ::ffff:1.2.3.4
  const lastColon = h.lastIndexOf(":");
  if (lastColon !== -1 && h.slice(lastColon + 1).includes(".")) {
    const v4 = parseIPv4(h.slice(lastColon + 1));
    if (!v4) return null;
    tail = v4;
    h = h.slice(0, lastColon + 1) + "0:0";
  }
  const halves = h.split("::");
  if (halves.length > 2) return null;
  const toGroups = (part: string): number[] | null => {
    if (part === "") return [];
    const out: number[] = [];
    for (const g of part.split(":")) {
      if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
      out.push(parseInt(g, 16));
    }
    return out;
  };
  const head = toGroups(halves[0]);
  const rest = halves.length === 2 ? toGroups(halves[1]) : [];
  if (!head || !rest) return null;
  let groups: number[];
  if (halves.length === 2) {
    const missing = 8 - head.length - rest.length;
    if (missing < 1) return null;
    groups = [...head, ...new Array(missing).fill(0), ...rest];
  } else {
    groups = head;
  }
  if (groups.length !== 8) return null;
  const bytes: number[] = [];
  for (const g of groups) bytes.push(g >> 8, g & 0xff);
  if (tail.length === 4) {
    bytes[12] = tail[0];
    bytes[13] = tail[1];
    bytes[14] = tail[2];
    bytes[15] = tail[3];
  }
  return bytes;
}

function isPrivateIPv6(host: string): boolean {
  // URL hostnames keep IPv6 in brackets; normalise and lower-case first.
  const h = host.replace(/^\[/, "").replace(/\]$/, "").toLowerCase();
  const b = parseIPv6(h);
  if (!b) return true; // not a well-formed address: refuse rather than guess
  const zero = (from: number, to: number) => b.slice(from, to).every((x) => x === 0);
  const v4 = (at: number) => isPrivateIPv4(b.slice(at, at + 4));

  if (zero(0, 16)) return true;                               // ::
  if (zero(0, 15) && b[15] === 1) return true;                // ::1
  if (b[0] === 0xfe && (b[1] & 0xc0) === 0x80) return true;   // fe80::/10 link-local
  if (b[0] === 0xfe && (b[1] & 0xc0) === 0xc0) return true;   // fec0::/10 site-local
  if ((b[0] & 0xfe) === 0xfc) return true;                    // fc00::/7 unique local
  if (b[0] === 0xff) return true;                             // ff00::/8 multicast
  // IPv4-mapped ::ffff:0:0/96 and IPv4-compatible ::/96 inherit the v4 verdict.
  if (zero(0, 10) && b[10] === 0xff && b[11] === 0xff) return v4(12);
  if (zero(0, 12)) return v4(12);
  // NAT64 64:ff9b::/96 embeds the v4 address; the local-use /48 is refused.
  if (b[0] === 0x00 && b[1] === 0x64 && b[2] === 0xff && b[3] === 0x9b) {
    if (zero(4, 12)) return v4(12);
    if (b[4] === 0x00 && b[5] === 0x01) return true;
    return false;
  }
  // 6to4 2002::/16 embeds the v4 address in bytes 2-5.
  if (b[0] === 0x20 && b[1] === 0x02) return v4(2);
  // Teredo 2001::/32 and documentation 2001:db8::/32 are never a public destination.
  if (b[0] === 0x20 && b[1] === 0x01 && b[2] === 0x00 && b[3] === 0x00) return true;
  if (b[0] === 0x20 && b[1] === 0x01 && b[2] === 0x0d && b[3] === 0xb8) return true;
  return false;
}

/** Would fetching this hostname reach something internal? */
export function isInternalHostname(hostname: string): boolean {
  // A trailing dot is the same name ("localhost." is localhost).
  const host = hostname.toLowerCase().trim().replace(/\.+$/, "");
  if (!host) return true;
  if (BLOCKED_HOSTNAMES.has(host)) return true;
  if (BLOCKED_SUFFIXES.some((suffix) => host.endsWith(suffix))) return true;
  if (host.includes(":") || host.startsWith("[")) return isPrivateIPv6(host);
  const octets = parseIPv4(host);
  if (octets) return isPrivateIPv4(octets);
  // Decimal / octal / hex integer forms of an IPv4 address ("2130706433" is
  // 127.0.0.1). Any all-digit or 0x-prefixed host is refused rather than
  // decoded — nothing legitimate is spelled that way.
  if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) return true;
  return false;
}

export class BlockedUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BlockedUrlError";
  }
}

/**
 * Parse and vet a caller-supplied URL. Throws `BlockedUrlError` when the URL is
 * malformed, not http(s), or names something internal.
 */
export function assertPublicHttpUrl(raw: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new BlockedUrlError("Invalid URL format");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new BlockedUrlError("Only HTTP/HTTPS URLs are supported");
  }
  if (isInternalHostname(parsed.hostname)) {
    throw new BlockedUrlError("That address is not reachable from here");
  }
  return parsed;
}

/** True when the URL is public and http(s) — the non-throwing form. */
export function isPublicHttpUrl(raw: string): boolean {
  try {
    assertPublicHttpUrl(raw);
    return true;
  } catch {
    return false;
  }
}

export interface SafeFetchResult {
  response: Response;
  /** The URL the response actually came from, after redirects. */
  finalUrl: string;
}

/**
 * `fetch` with every hop vetted.
 *
 * Redirects are followed manually — `redirect: "follow"` would hand the
 * runtime a chance to land somewhere rule 1 rejected.
 */
export async function safeFetch(
  raw: string,
  init: RequestInit = {},
  maxRedirects = 5,
): Promise<SafeFetchResult> {
  let current = assertPublicHttpUrl(raw);

  for (let hop = 0; hop <= maxRedirects; hop++) {
    await assertResolvesPublic(current.hostname);
    const response = await fetch(current.toString(), { ...init, redirect: "manual" });

    const isRedirect = response.status >= 300 && response.status < 400;
    const location = response.headers.get("location");
    if (!isRedirect || !location) {
      return { response, finalUrl: current.toString() };
    }

    // Drain the redirect body so the connection can be reused.
    await response.body?.cancel().catch(() => {});

    const next = new URL(location, current);
    if (next.protocol !== "http:" && next.protocol !== "https:") {
      throw new BlockedUrlError("Redirected to an unsupported protocol");
    }
    if (isInternalHostname(next.hostname)) {
      throw new BlockedUrlError("Redirected to an address that is not reachable from here");
    }
    current = next;
  }

  throw new BlockedUrlError("Too many redirects");
}

// ---------------------------------------------------------------------------
// DNS check
// ---------------------------------------------------------------------------

export type DnsResolver = (hostname: string, type: "A" | "AAAA") => Promise<string[]>;

const defaultResolver: DnsResolver = (hostname, type) => Deno.resolveDns(hostname, type);
let resolver: DnsResolver = defaultResolver;

/** Swap the DNS resolver (tests); pass null to restore the runtime's. */
export function setDnsResolver(next: DnsResolver | null): void {
  resolver = next ?? defaultResolver;
}

function isIpLiteral(host: string): boolean {
  return host.startsWith("[") || host.includes(":") || parseIPv4(host) !== null;
}

/**
 * Errors that mean "this runtime cannot do DNS lookups at all", as opposed to
 * "this name did not resolve". The edge runtime is not guaranteed to expose
 * `Deno.resolveDns`; if it does not, refusing every fetch would take down
 * download-media, the ingest functions and the transcribers, so the check
 * degrades to the hostname/IP-literal rules above (logged once) instead.
 */
function isResolverUnavailable(err: unknown): boolean {
  if (err instanceof TypeError) return true; // Deno.resolveDns is not a function
  const name = (err as { name?: string } | null)?.name;
  return name === "NotSupported" || name === "PermissionDenied" || name === "NotCapable";
}

let warnedUnavailable = false;

/**
 * Resolve A and AAAA and refuse when any answer is internal, or when nothing
 * resolves at all (fail closed). Only a runtime with no DNS API skips the
 * check — see `isResolverUnavailable`.
 */
export async function assertResolvesPublic(hostname: string): Promise<void> {
  const host = hostname.toLowerCase().replace(/\.+$/, "");
  if (isIpLiteral(host)) return;
  const settled = await Promise.allSettled([
    Promise.resolve().then(() => resolver(host, "A")),
    Promise.resolve().then(() => resolver(host, "AAAA")),
  ]);
  const answers: string[] = [];
  for (const r of settled) if (r.status === "fulfilled") answers.push(...r.value);
  if (
    answers.length === 0 &&
    settled.every((r) => r.status === "rejected" && isResolverUnavailable(r.reason))
  ) {
    if (!warnedUnavailable) {
      warnedUnavailable = true;
      console.warn("safeFetch: DNS resolution unavailable in this runtime; hostname checks only");
    }
    return;
  }
  if (answers.length === 0) throw new BlockedUrlError("That address could not be resolved");
  if (answers.some((a) => isInternalHostname(a))) {
    throw new BlockedUrlError("That address is not reachable from here");
  }
}

// ---------------------------------------------------------------------------
// Our own storage, and bounded reads.
// ---------------------------------------------------------------------------

function hostOf(raw: string): string | null {
  try {
    return new URL(raw).hostname.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * True only for an https URL on storage this project owns: the Supabase
 * project host under `/storage/v1/object/`, the configured R2 public base, or
 * the account's R2 presigned-URL host. Used by the transcription functions,
 * which are handed an audio URL by the browser but only ever need our own.
 */
export function isOwnStorageUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.username || u.password) return false;
  if (u.port && u.port !== "443") return false;
  const host = u.hostname.toLowerCase();

  const supabaseHost = hostOf(Deno.env.get("SUPABASE_URL") ?? "");
  if (supabaseHost && host === supabaseHost && u.pathname.startsWith("/storage/v1/object/")) {
    return true;
  }

  const r2Base = (Deno.env.get("R2_PUBLIC_BASE_URL") ?? "").trim();
  if (r2Base) {
    try {
      const base = new URL(r2Base);
      const basePath = base.pathname.replace(/\/+$/, "");
      if (
        base.protocol === "https:" && host === base.hostname.toLowerCase() &&
        (u.pathname === basePath || u.pathname.startsWith(basePath + "/"))
      ) return true;
    } catch { /* misconfigured base: not a match */ }
  }

  const accountId = (Deno.env.get("R2_ACCOUNT_ID") ?? "").trim().toLowerCase();
  if (accountId) {
    const r2Host = `${accountId}.r2.cloudflarestorage.com`;
    if (host === r2Host || host.endsWith(`.${r2Host}`)) return true;
  }

  return false;
}

/** Throws `BlockedUrlError` unless `isOwnStorageUrl`. Returns the parsed URL. */
export function assertOwnStorageUrl(raw: unknown): URL {
  if (typeof raw !== "string" || !isOwnStorageUrl(raw)) {
    throw new BlockedUrlError("Audio must come from this app's storage");
  }
  return new URL(raw);
}

/** Default ceiling for audio fetched on a caller's behalf. */
export const MAX_FETCH_BYTES = 25 * 1024 * 1024;

export class ResponseTooLargeError extends Error {
  constructor(public readonly limit: number) {
    super(`Response exceeded ${limit} bytes`);
    this.name = "ResponseTooLargeError";
  }
}

/** Throw early when Content-Length already says the body is too big. */
export function assertContentLengthWithin(response: Response, limit: number): void {
  const header = response.headers.get("content-length");
  const declared = header === null ? NaN : Number(header);
  if (Number.isFinite(declared) && declared > limit) throw new ResponseTooLargeError(limit);
}

/** Pass a body through, erroring the stream once it passes `limit` bytes. */
export function capStream(body: ReadableStream<Uint8Array>, limit: number): ReadableStream<Uint8Array> {
  let seen = 0;
  return body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        seen += chunk.byteLength;
        if (seen > limit) {
          controller.error(new ResponseTooLargeError(limit));
          return;
        }
        controller.enqueue(chunk);
      },
    }),
  );
}

/** Read a response fully, refusing past `limit` bytes (Content-Length first, then while streaming). */
export async function readBodyCapped(response: Response, limit = MAX_FETCH_BYTES): Promise<Uint8Array> {
  assertContentLengthWithin(response, limit);
  if (!response.body) return new Uint8Array(0);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel().catch(() => {});
      throw new ResponseTooLargeError(limit);
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out;
}
