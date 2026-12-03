/**
 * CORS headers for Supabase Edge Functions.
 *
 * In production, set the ALLOWED_ORIGINS secret (comma-separated) to restrict
 * which origins may call your functions.  When the variable is not set the
 * default is to allow only the known production domain.
 */
// ingleezy.app is the current production domain (see index.html's canonical
// link/OG tags); lahja-arabic.lovable.app is kept for the pre-rebrand Lovable
// preview URL in case it's still linked anywhere.
const DEFAULT_ORIGINS = 'https://ingleezy.app,https://lahja-arabic.lovable.app';

function getAllowedOrigins(): string[] {
  const raw = Deno.env.get('ALLOWED_ORIGINS') ?? DEFAULT_ORIGINS;
  return raw.split(',').map(o => o.trim()).filter(Boolean);
}

/**
 * The canonical production origin (first entry in ALLOWED_ORIGINS / DEFAULT_ORIGINS).
 */
export function getProductionOrigin(): string {
  return getAllowedOrigins()[0] ?? 'https://ingleezy.app';
}

/**
 * Is this an http origin on the developer's own machine?
 *
 * Parsed rather than prefix-matched: `startsWith('http://localhost')` also
 * admits `http://localhost.attacker.com`. The hostname must be exactly
 * `localhost` or `127.0.0.1`; any port is fine.
 */
export function isLocalOrigin(origin: string): boolean {
  try {
    const u = new URL(origin);
    return u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1');
  } catch {
    return false;
  }
}

/**
 * The origin to build a redirect URL (Stripe success/cancel/return) from.
 *
 * The request's Origin is attacker-controllable outside a browser, so it is
 * used only when it is on the CORS allow-list (or a local dev origin);
 * anything else gets the production origin.
 */
export function getSafeReturnOrigin(req?: Request): string {
  const origin = req?.headers?.get('origin') ?? '';
  if (origin && (getAllowedOrigins().includes(origin) || isLocalOrigin(origin))) return origin;
  return getProductionOrigin();
}

/**
 * Return CORS headers that mirror the request's Origin header only when it
 * matches the allow-list.  For unknown origins the Access-Control-Allow-Origin
 * header is omitted so browsers will block the response.
 */
export function getCorsHeaders(req?: Request): Record<string, string> {
  const origin = req?.headers?.get('origin') ?? '';
  const allowed = getAllowedOrigins();

  // During local development (localhost / 127.0.0.1) always allow
  const isLocal = isLocalOrigin(origin);
  // Allow Lovable preview/sandbox subdomains (e.g. id-preview--*.lovable.app, *.lovable.dev)
  const isLovablePreview = /^https:\/\/([a-z0-9-]+\.)*(lovable\.(app|dev)|lovableproject\.com)$/i.test(origin);
  const matchedOrigin = allowed.includes(origin) || isLocal || isLovablePreview ? origin : '';

  return {
    ...(matchedOrigin ? { 'Access-Control-Allow-Origin': matchedOrigin } : {}),
    'Access-Control-Allow-Headers':
      'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
    'Vary': 'Origin',
  };
}