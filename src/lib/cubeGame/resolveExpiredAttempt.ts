import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";

export type CubeGameState = {
  run_id: string;
  current_round_index: number;
  round_status: "OPEN" | "CLAIMED" | "ROUND_FINISHED" | "GAME_FINISHED";
  holder_participant_id: string | null;
  claimed_at: string | null;
  claim_expires_at: string | null;
  status_version: number;
};

// Called at the top of every cube route (participant poll, presenter
// poll, claim, submit) -- same lazy-expiry rationale as devils-plan's
// resolveExpiredAttempt: this app is polling-based with no background
// worker, so the next request to arrive notices and resolves an
// expired attempt. A timeout here docks the holder the wrong-answer
// penalty and reopens the lock -- the round itself is NOT advanced
// (same as a wrong submit), since only a correct guess ever ends a
// cube round.
export async function resolveExpiredAttempt(
  admin: ReturnType<typeof createAdminClient>,
  runId: string,
): Promise<CubeGameState | null> {
  const { data: state } = await admin
    .from("cube_game_state")
    .select("*")
    .eq("run_id", runId)
    .maybeSingle();
  if (!state) return null;
  if (state.round_status !== "CLAIMED" || !state.claim_expires_at) return state;
  if (new Date(state.claim_expires_at).getTime() > Date.now()) return state;
  if (!state.holder_participant_id) return state;

  const { data: settings } = await admin
    .from("cube_settings")
    .select("wrong_points")
    .eq("run_id", runId)
    .maybeSingle();
  const wrongPoints = settings?.wrong_points ?? 0;
  const timedOutParticipantId = state.holder_participant_id;

  // CAS first, insert only on success -- see devils-plan's
  // resolveExpiredAttempt for why: several polling requests can notice
  // the same expired claim_expires_at at once, and inserting before the
  // CAS let every one of them record a duplicate TIMEOUT attempt.
  const { data: updated } = await admin
    .from("cube_game_state")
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

  if (!updated) {
    const { data: fresh } = await admin
      .from("cube_game_state")
      .select("*")
      .eq("run_id", runId)
      .maybeSingle();
    return fresh ?? null;
  }

  await admin.from("cube_attempts").insert({
    run_id: runId,
    round_index: state.current_round_index,
    participant_id: timedOutParticipantId,
    submitted_value: -1,
    result: "TIMEOUT",
    points_delta: wrongPoints,
  });

  await admin
    .from("cube_attempt_locks")
    .delete()
    .eq("run_id", runId)
    .eq("holder_participant_id", timedOutParticipantId);

  return updated;
}
