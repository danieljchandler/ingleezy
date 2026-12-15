
/**
 * The settle report for a finished voice call: how long it ran and which hold
 * to release, posted to `realtime-session-token` (action "report"). Keepalive so
 * it survives a closing tab. Returns the learner's fresh remaining seconds, or
 * null when the answer carried none or the request failed; never throws.
 */
export async function postVoiceUsageReport(args: {
  token: string;
  mode: "practice" | "assistant";
  seconds: number;
  engine: string;
  reservationId: string | null;
}): Promise<number | null> {
  try {
    const resp = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/realtime-session-token`, {
      method: "POST",
      keepalive: true,
      headers: {
        "Authorization": `Bearer ${args.token}`,
        "apikey": import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        action: "report",
        mode: args.mode,
        seconds: args.seconds,
        engine: args.engine,
        ...(args.reservationId ? { reservation_id: args.reservationId } : {}),
      }),
    });
    if (!resp.ok) return null;
    const payload = (await resp.json().catch(() => null)) as { voice_remaining_seconds?: unknown } | null;
    return typeof payload?.voice_remaining_seconds === "number" ? payload.voice_remaining_seconds : null;
  } catch {
    return null;
  }
}
