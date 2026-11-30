import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";
import type { CubeGameState } from "./resolveExpiredAttempt";

// Marks the current round ROUND_FINISHED without moving to the next
// round yet -- called when the correct answer is found (submit route)
// or the presenter force-skips. The presenter must click again
// ("다음 라운드로" / "최종 순위 보기") to actually advance (advanceRound
// below) -- same two-phase pattern as devils-plan's finishRound/
// advanceRound split (R: 진행자가 버튼 눌러야 다음문제로 넘어가거나
// 최종순위로 가거나 해야된다, applied uniformly across every MATH_GAME
// sub-game). Unlike devils-plan, there's nothing to reveal here: the
// correct count stays hidden even now (R4 holds through round end,
// not just during it) -- this function has no "unsolved answers"
// concept at all, a cube round only ever has the one number.
export async function finishRound(
  admin: ReturnType<typeof createAdminClient>,
  runId: string,
  state: CubeGameState,
): Promise<{ error?: string }> {
  await admin.from("cube_attempt_locks").delete().eq("run_id", runId);

  const { error } = await admin
    .from("cube_game_state")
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
  state: CubeGameState,
  roundCount: number,
): Promise<{ error?: string }> {
  const isLastRound = state.current_round_index + 1 >= roundCount;

  const { error: stateError } = await admin
    .from("cube_game_state")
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
