import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";
import { nextSeatParticipantId } from "./turnOrder";
import { buildActiveTurnFields } from "./turnAssignment";

export type BaseballGameState = {
  run_id: string;
  current_round_index: number;
  round_status: "TURN_ACTIVE" | "ROUND_FINISHED" | "GAME_FINISHED";
  current_turn_participant_id: string | null;
  turn_claimed_at: string | null;
  turn_expires_at: string | null;
  status_version: number;
};

// Called at the top of every baseball route (participant poll, presenter
// poll, guess) -- this app is polling-based with no background worker,
// so an expired turn is only ever noticed lazily, on whichever request
// happens to arrive next. If the holder's device goes completely
// unresponsive, the next poll (<=2.5s away) still advances the game,
// same "server clock enforces the deadline" principle as answer/
// route.ts's closes_at check.
export async function resolveExpiredTurn(
  admin: ReturnType<typeof createAdminClient>,
  runId: string,
): Promise<BaseballGameState | null> {
  const { data: state } = await admin
    .from("baseball_game_state")
    .select("*")
    .eq("run_id", runId)
    .maybeSingle();
  if (!state) return null;
  if (state.round_status !== "TURN_ACTIVE" || !state.turn_expires_at) return state;
  if (new Date(state.turn_expires_at).getTime() > Date.now()) return state;
  if (!state.current_turn_participant_id) return state;

  await admin.from("baseball_guesses").insert({
    run_id: runId,
    round_index: state.current_round_index,
    participant_id: state.current_turn_participant_id,
    is_timeout: true,
  });

  const nextId = await nextSeatParticipantId(
    admin,
    runId,
    state.current_turn_participant_id,
  );

  const { data: settings } = await admin
    .from("baseball_settings")
    .select("time_limit_seconds")
    .eq("run_id", runId)
    .maybeSingle();
  if (!settings) return state;

  const { data: updated } = await admin
    .from("baseball_game_state")
    .update({
      ...buildActiveTurnFields(nextId, settings.time_limit_seconds),
      status_version: state.status_version + 1,
      updated_at: new Date().toISOString(),
    })
    .eq("run_id", runId)
    .eq("status_version", state.status_version)
    .select("*")
    .maybeSingle();

  // If the CAS lost the race (someone else resolved it a moment earlier),
  // re-read the current row rather than returning the stale pre-update one.
  if (updated) return updated;
  const { data: fresh } = await admin
    .from("baseball_game_state")
    .select("*")
    .eq("run_id", runId)
    .maybeSingle();
  return fresh ?? null;
}
