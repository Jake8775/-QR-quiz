import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";

export type DevilsPlanGameState = {
  run_id: string;
  current_round_index: number;
  round_status: "OPEN" | "CLAIMED" | "ROUND_FINISHED" | "GAME_FINISHED";
  holder_participant_id: string | null;
  claimed_at: string | null;
  claim_expires_at: string | null;
  status_version: number;
};

// Called at the top of every devils-plan route (participant poll,
// presenter poll, claim, submit) -- same lazy-expiry rationale as
// baseball's resolveExpiredTurn: this app is polling-based with no
// background worker, so the next request to arrive (<=2.5s away)
// notices and resolves an expired attempt. Unlike baseball, a timeout
// here doesn't hand the turn to anyone in particular (first-come-
// first-served, not seat rotation) -- it just docks the holder the
// wrong-answer penalty (R9, confirmed with the user: timeout == wrong
// answer) and reopens the lock for whoever claims next.
export async function resolveExpiredAttempt(
  admin: ReturnType<typeof createAdminClient>,
  runId: string,
): Promise<DevilsPlanGameState | null> {
  const { data: state } = await admin
    .from("devils_plan_game_state")
    .select("*")
    .eq("run_id", runId)
    .maybeSingle();
  if (!state) return null;
  if (state.round_status !== "CLAIMED" || !state.claim_expires_at) return state;
  if (new Date(state.claim_expires_at).getTime() > Date.now()) return state;
  if (!state.holder_participant_id) return state;

  const { data: settings } = await admin
    .from("devils_plan_settings")
    .select("wrong_points")
    .eq("run_id", runId)
    .maybeSingle();
  const wrongPoints = settings?.wrong_points ?? 0;

  await admin.from("devils_plan_attempts").insert({
    run_id: runId,
    round_index: state.current_round_index,
    participant_id: state.holder_participant_id,
    cell_indices: [],
    display_expression: "",
    result: "TIMEOUT",
    points_delta: wrongPoints,
  });

  await admin
    .from("devils_plan_attempt_locks")
    .delete()
    .eq("run_id", runId)
    .eq("holder_participant_id", state.holder_participant_id);

  const { data: updated } = await admin
    .from("devils_plan_game_state")
    .update({
      round_status: "OPEN",
      holder_participant_id: null,
      claimed_at: null,
      claim_expires_at: null,
      status_version: state.status_version + 1,
      updated_at: new Date().toISOString(),
    })
    .eq("run_id", runId)
    .eq("status_version", state.status_version)
    .select("*")
    .maybeSingle();

  // If the CAS lost the race (someone else resolved it a moment
  // earlier), re-read the current row rather than returning the stale
  // pre-update one.
  if (updated) return updated;
  const { data: fresh } = await admin
    .from("devils_plan_game_state")
    .select("*")
    .eq("run_id", runId)
    .maybeSingle();
  return fresh ?? null;
}
