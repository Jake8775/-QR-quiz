import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";
import type { DevilsPlanGameState } from "./resolveExpiredAttempt";

// Marks the current round as finished WITHOUT moving to the next round
// yet -- called both when every answer combo has been consumed (submit
// route) and when the presenter force-skips a round that still has
// unconsumed combos. Either way, the round now sits in ROUND_FINISHED
// so the presenter and every participant can see which combos (if any)
// went unsolved (R: 참가자가 포기하면 못 푼 정답을 볼 수 있게) before the
// presenter explicitly advances past it with advanceRound below (R: 진행자가
// 버튼 눌러야 다음문제로 넘어가거나 최종순위로 가거나 해야된다). The
// round_index itself never changes here.
export async function finishRound(
  admin: ReturnType<typeof createAdminClient>,
  runId: string,
  state: DevilsPlanGameState,
): Promise<{ error?: string }> {
  await admin.from("devils_plan_attempt_locks").delete().eq("run_id", runId);

  const { error } = await admin
    .from("devils_plan_game_state")
    .update({
      round_status: "ROUND_FINISHED",
      holder_participant_id: null,
      claimed_at: null,
      claim_expires_at: null,
      status_version: state.status_version + 1,
      updated_at: new Date().toISOString(),
    })
    .eq("run_id", runId)
    .eq("status_version", state.status_version);
  if (error) {
    return { error: "라운드 종료 처리에 실패했습니다" };
  }
  return {};
}

// Called only once the round is already ROUND_FINISHED (the presenter
// clicking "다음 라운드로" / "최종 순위 보기") -- the actual transition to
// the next round_index (back to OPEN) or, on the last round, to
// GAME_FINISHED + quiz_runs.status='FINISHED'.
export async function advanceRound(
  admin: ReturnType<typeof createAdminClient>,
  runId: string,
  state: DevilsPlanGameState,
  roundCount: number,
): Promise<{ error?: string }> {
  const isLastRound = state.current_round_index + 1 >= roundCount;

  const { error: stateError } = await admin
    .from("devils_plan_game_state")
    .update({
      current_round_index: isLastRound ? state.current_round_index : state.current_round_index + 1,
      round_status: isLastRound ? "GAME_FINISHED" : "OPEN",
      holder_participant_id: null,
      claimed_at: null,
      claim_expires_at: null,
      status_version: state.status_version + 1,
      updated_at: new Date().toISOString(),
    })
    .eq("run_id", runId)
    .eq("status_version", state.status_version);
  if (stateError) {
    return { error: "라운드 전환에 실패했습니다" };
  }

  if (isLastRound) {
    await admin
      .from("quiz_runs")
      .update({ status: "FINISHED", finished_at: new Date().toISOString() })
      .eq("id", runId);
  }

  return {};
}
