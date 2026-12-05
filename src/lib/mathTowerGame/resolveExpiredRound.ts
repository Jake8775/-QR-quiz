import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";

export type MathTowerGameState = {
  run_id: string;
  current_round_index: number;
  round_status: "OPEN" | "ROUND_FINISHED" | "GAME_FINISHED";
  round_opened_at: string;
  status_version: number;
};

// Called at the top of every math-tower route (participant poll,
// presenter poll, submit) -- same lazy-expiry "next poll notices and
// resolves" rationale as devils-plan's resolveExpiredAttempt, but
// scoped to the WHOLE ROUND instead of an individual's claim (there is
// no individual claim in this game -- R: 락이 없는 동시제출형). Unlike
// devils-plan, expiry here does NOT dock anyone any points -- nobody
// was "holding" anything when the clock ran out; it just flips the
// round to ROUND_FINISHED so unsolved combos can be revealed (same
// shape as a presenter force-skip).
export async function resolveExpiredRound(
  admin: ReturnType<typeof createAdminClient>,
  runId: string,
): Promise<MathTowerGameState | null> {
  const { data: state } = await admin
    .from("math_tower_game_state")
    .select("*")
    .eq("run_id", runId)
    .maybeSingle();
  if (!state) return null;
  if (state.round_status !== "OPEN") return state;

  const { data: settings } = await admin
    .from("math_tower_settings")
    .select("time_limit_seconds")
    .eq("run_id", runId)
    .maybeSingle();
  if (!settings) return state;

  const deadline = new Date(state.round_opened_at).getTime() + settings.time_limit_seconds * 1000;
  if (Date.now() < deadline) return state;

  // CAS: several concurrent requests (participant polls, submits) can
  // all notice the same expired round at once -- only one should
  // actually flip the status (idempotent either way, but avoids
  // redundant writes).
  const { data: updated } = await admin
    .from("math_tower_game_state")
    .update({
      round_status: "ROUND_FINISHED",
      status_version: state.status_version + 1,
      updated_at: new Date().toISOString(),
    })
    .eq("run_id", runId)
    .eq("status_version", state.status_version)
    .select("*")
    .maybeSingle();

  if (updated) return updated;
  const { data: fresh } = await admin
    .from("math_tower_game_state")
    .select("*")
    .eq("run_id", runId)
    .maybeSingle();
  return fresh ?? null;
}
