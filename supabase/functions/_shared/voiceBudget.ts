// IO half of the voice-minute budget — reads and writes the voice_usage table
// under the service role. The arithmetic lives in voiceBudgetCore.ts so the
// Vitest suite can cover it; this module is Deno-only.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { monthWindow, settledSeconds } from "./voiceBudgetCore.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

// One client per isolate, same as usageCap: this runs on the mint path of
// every voice call.
let cached: ReturnType<typeof createClient> | null = null;
function admin() {
  if (!cached) {
    cached = createClient(SUPABASE_URL, SERVICE_ROLE, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return cached;
}

/**
 * Seconds of voice this user has consumed in the current UTC calendar month.
 * Fails open to 0: a broken meter must degrade to "not enforced", never to
 * "voice is down".
 */
export async function getMonthUsedSeconds(userId: string, now: Date = new Date()): Promise<number> {
  try {
    const { start, end } = monthWindow(now);
    const { data, error } = await admin()
      .from("voice_usage")
      .select("seconds")
      .eq("user_id", userId)
      .gte("created_at", start)
      .lt("created_at", end);
    if (error) {
      console.warn("[voiceBudget] usage query failed:", error.message);
      return 0;
    }
    const rows = (data ?? []) as Array<{ seconds: unknown }>;
    return rows.reduce((sum, row) => {
      const s = typeof row.seconds === "number" ? row.seconds : Number(row.seconds);
      return sum + (Number.isFinite(s) && s > 0 ? s : 0);
    }, 0);
  } catch (e) {
    console.warn("[voiceBudget] usage query threw:", e instanceof Error ? e.message : e);
    return 0;
  }
}

/**
 * Record a finished call. Callers pass already-clamped seconds
 * (voiceBudgetCore.clampReportedSeconds); zero-length calls are dropped here
 * rather than stored. Errors are logged and swallowed — losing one usage row
 * is better than failing the learner's teardown request.
 */
export async function recordVoiceUsage(
  userId: string,
  mode: "practice" | "assistant",
  seconds: number,
): Promise<void> {
  if (seconds <= 0) return;
  try {
    const { error } = await admin()
      .from("voice_usage")
      .insert([{ user_id: userId, mode, seconds }]);
    if (error) console.warn("[voiceBudget] insert failed:", error.message);
  } catch (e) {
    console.warn("[voiceBudget] insert threw:", e instanceof Error ? e.message : e);
  }
}

/**
 * Hold `seconds` of the learner's budget for a call about to open, as an
 * ordinary usage row the month's sum already counts. Returns the row id so the
 * report can settle it, or null when the hold could not be written — which
 * fails open, like the rest of the meter: the call proceeds unreserved and its
 * report is recorded the old way.
 */
export async function reserveVoiceSeconds(
  userId: string,
  mode: "practice" | "assistant",
  seconds: number,
): Promise<string | null> {
  if (seconds <= 0) return null;
  try {
    const { data, error } = await admin()
      .from("voice_usage")
      .insert([{ user_id: userId, mode, seconds }])
      .select("id");
    if (error) {
      console.warn("[voiceBudget] reserve failed:", error.message);
      return null;
    }
    const id = (data as Array<{ id?: unknown }> | null)?.[0]?.id;
    return typeof id === "string" ? id : null;
  } catch (e) {
    console.warn("[voiceBudget] reserve threw:", e instanceof Error ? e.message : e);
    return null;
  }
}

/** Give a hold back — the upstream refused to open the call. */
export async function releaseVoiceReservation(userId: string, reservationId: string | null): Promise<void> {
  if (!reservationId) return;
  try {
    const { error } = await admin()
      .from("voice_usage")
      .delete()
      .eq("id", reservationId)
      .eq("user_id", userId);
    if (error) console.warn("[voiceBudget] release failed:", error.message);
  } catch (e) {
    console.warn("[voiceBudget] release threw:", e instanceof Error ? e.message : e);
  }
}

/** A reservation older than this is not the call a fresh report describes. */
const LOOKUP_WINDOW_MS = 3 * 60 * 60 * 1000;

/**
 * Settle the caller's reservation to what the call is charged
 * (voiceBudgetCore.settledSeconds). `reservationId` is what the mint returned;
 * a client that predates it names none, so the learner's most recent row in
 * that mode stands in. Returns the seconds now charged, or null when there was
 * no reservation to settle (the caller then records the report as a new row).
 */
export async function settleVoiceReservation(
  userId: string,
  mode: "practice" | "assistant",
  reservationId: unknown,
  reportedSeconds: unknown,
  now: Date = new Date(),
): Promise<number | null> {
  try {
    const db = admin();
    let query = db
      .from("voice_usage")
      .select("id, seconds, created_at")
      .eq("user_id", userId);
    if (typeof reservationId === "string" && reservationId) {
      query = query.eq("id", reservationId);
    } else {
      query = query
        .eq("mode", mode)
        .gte("created_at", new Date(now.getTime() - LOOKUP_WINDOW_MS).toISOString());
    }
    const { data, error } = await query.order("created_at", { ascending: false }).limit(1);
    if (error) {
      console.warn("[voiceBudget] settle lookup failed:", error.message);
      return null;
    }
    const row = (data as Array<{ id: string; seconds: unknown; created_at: string }> | null)?.[0];
    if (!row || typeof row.id !== "string") return null;
    const held = Number(row.seconds);
    const mintedAt = new Date(row.created_at).getTime();
    if (!Number.isFinite(held) || held <= 0 || !Number.isFinite(mintedAt)) return null;
    const elapsed = (now.getTime() - mintedAt) / 1000;
    const charged = settledSeconds(reportedSeconds, held, elapsed);
    if (charged === held) return held;
    if (charged <= 0) {
      await db.from("voice_usage").delete().eq("id", row.id).eq("user_id", userId);
      return 0;
    }
    const { error: upErr } = await db
      .from("voice_usage")
      .update({ seconds: charged })
      .eq("id", row.id)
      .eq("user_id", userId);
    if (upErr) {
      console.warn("[voiceBudget] settle update failed:", upErr.message);
      return held;
    }
    return charged;
  } catch (e) {
    console.warn("[voiceBudget] settle threw:", e instanceof Error ? e.message : e);
    return null;
  }
}
