/**
 * An invite code waiting for its account's email to be confirmed.
 *
 * Redeeming needs a signed-in caller, and a new account has no session until
 * its address is confirmed. Trying anyway told people their good code was bad.
 * The code waits here instead, tied to the address it was given with, and is
 * redeemed on the first signed-in visit (Onboarding, where every new account
 * lands).
 */
const KEY = "ingleezy:pending-invite";

export function savePendingInvite(email: string, code: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ email: email.trim().toLowerCase(), code }));
  } catch {
    /* storage unavailable: the account still works, the code stays unspent */
  }
}

/** The code waiting for this address, if there is one. */
export function readPendingInvite(email: string | null | undefined): string | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as { email?: unknown; code?: unknown } | null;
    return email && saved?.email === email.trim().toLowerCase() && typeof saved.code === "string" ? saved.code : null;
  } catch {
    return null;
  }
}

export function clearPendingInvite(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* storage unavailable */
  }
}
