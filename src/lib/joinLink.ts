/**
 * Links that bring someone new in, and what they carry.
 *
 * `?ref=` is a friend's referral code. It arrives on the landing page, minutes
 * or days before there is an account to credit, so it is kept on the browser
 * until sign-up is done (onboarding redeems it). `?invite=` is a beta code an
 * admin sent; the sign-up form fills it in. Not `?code=`: Supabase reads that
 * name as its own sign-in reply.
 */
export const JOIN_PATH = "/auth?mode=signup";

const KEY = "ingleezy:pending-referral";
const CODE_RE = /^[A-Z0-9-]{4,32}$/;

const cleanCode = (value: string | null): string | null => {
  const code = value?.trim().toUpperCase() ?? "";
  return CODE_RE.test(code) ? code : null;
};

/** What the sign-up form should open with. */
export function readJoinParams(search: string): { signup: boolean; invite: string } {
  const params = new URLSearchParams(search);
  const invite = cleanCode(params.get("invite")) ?? "";
  return { signup: params.get("mode") === "signup" || !!invite || params.has("ref"), invite };
}

/** Keep the friend's code a link carried. The first friend to invite gets the credit. */
export function rememberReferral(search: string): void {
  const code = cleanCode(new URLSearchParams(search).get("ref"));
  if (!code || readReferral()) return;
  try {
    localStorage.setItem(KEY, code);
  } catch {
    /* storage unavailable: the learner can still type the code later */
  }
}

export function readReferral(): string | null {
  try {
    return cleanCode(localStorage.getItem(KEY));
  } catch {
    return null;
  }
}

export function forgetReferral(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* storage unavailable */
  }
}

/** Built on the address the app is open at, so the link works wherever it is hosted. */
export const referralUrl = (code: string): string => `${window.location.origin}/?ref=${encodeURIComponent(code)}`;
export const inviteUrl = (code: string): string => `${window.location.origin}/auth?invite=${encodeURIComponent(code)}`;
