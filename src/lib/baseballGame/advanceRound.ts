import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";
import type { BaseballGameState } from "./resolveExpiredTurn";
import { casUpdateGameState } from "./casUpdateGameState";
import { nextSeatParticipantId } from "./turnOrder";
import { buildActiveTurnFields } from "./turnAssignment";

// Marks the current round as finished WITHOUT moving to the next round
// yet -- same two-phase pattern as devils-plan/cube's finishRound, now
// applied to EVERY round (not just the last one): a correct guess used
// to jump straight into the next round's TURN_ACTIVE with no stop in
// between (R: 한 라운드 끝나고 다음 라운드 가는게 헷갈려), so the presenter
// never got a moment to show the round's result before the game moved
// on. The round_index itself never changes here.
export async function finishRound(
  admin: ReturnType<typeof createAdminClient>,
  runId: string,
  state: BaseballGameState,
): Promise<{ error?: string }> {
  const result = await casUpdateGameState(admin, runId, state.status_version, () => ({
    round_status: "ROUND_FINISHED",
    current_turn_participant_id: null,
    turn_claimed_at: null,
    turn_expires_at: null,
  }));
  if (!result.ok) {
    return { error: "라운드 종료 처리에 실패했습니다" };
  }
  return {};
}

// Called only once the round is already ROUND_FINISHED (the presenter
// clicking "다음 라운드로" / "최종 순위 보기") -- the actual transition to
// the next round's TURN_ACTIVE (unlike devils-plan/cube's plain "OPEN",
// baseball has to decide who holds the next round's first turn) or, on
// the last round, to GAME_FINISHED + quiz_runs.status='FINISHED'
// (absorbing what used to be the separate finish-game route).
export async function advanceRound(
  admin: ReturnType<typeof createAdminClient>,
  runId: string,
  state: BaseballGameState,
  roundCount: number,
): Promise<{ error?: string }> {
  const isLastRound = state.current_round_index + 1 >= roundCount;

  if (isLastRound) {
    const result = await casUpdateGameState(admin, runId, state.status_version, () => ({
      round_status: "GAME_FINISHED",
    }));
    if (!result.ok) {
      return { error: "라운드 전환에 실패했습니다" };
    }
    await admin
      .from("quiz_runs")
      .update({ status: "FINISHED", finished_at: new Date().toISOString() })
      .eq("id", runId);
    return {};
  }

  // Next round's first turn goes to the seat after whoever won the
  // round that just finished (same rule the win path always used --
  // finishRound already cleared current_turn_participant_id, so the
  // winner is looked up from baseball_round_results instead). If for
  // some reason there's no recorded winner, nextSeatParticipantId's own
  // "unknown afterParticipantId" fallback (seat 0) still picks someone.
  const { data: roundResult } = await admin
    .from("baseball_round_results")
    .select("winner_participant_id")
    .eq("run_id", runId)
    .eq("round_index", state.current_round_index)
    .maybeSingle();
  const nextTurnHolder = await nextSeatParticipantId(
    admin,
    runId,
    roundResult?.winner_participant_id ?? "",
  );

  const { data: settings } = await admin
    .from("baseball_settings")
    .select("time_limit_seconds")
    .eq("run_id", runId)
    .maybeSingle();
  if (!settings) {
    return { error: "not found" };
  }

  const result = await casUpdateGameState(admin, runId, state.status_version, () => ({
    current_round_index: state.current_round_index + 1,
    ...buildActiveTurnFields(nextTurnHolder, settings.time_limit_seconds),
  }));
  if (!result.ok) {
    return { error: "라운드 전환에 실패했습니다" };
  }
  return {};
}
