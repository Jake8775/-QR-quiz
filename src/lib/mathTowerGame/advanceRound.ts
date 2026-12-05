import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";
import type { MathTowerGameState } from "./resolveExpiredRound";

// Marks the current round as finished WITHOUT moving to the next round
// yet -- called when the round's time limit expires, when every
// participant/team has independently solved every answer combo (see
// progress.ts's hasEveryoneFinished), or when the presenter force-skips
// a round. Either way the round now sits in ROUND_FINISHED so the
// presenter and every participant can see every combo (R: 라운드
// 종료시 모두에게 정답 조합 다 공개) before the presenter explicitly
// advances past it with advanceRound below. Unlike devils-plan's
// finishRound, there is no attempt-lock table to clear here (R: 락 없는
// 동시제출형 -- 아무도 락을 쥐고 있지 않음).
export async function finishRound(
  admin: ReturnType<typeof createAdminClient>,
  runId: string,
  state: MathTowerGameState,
): Promise<{ error?: string }> {
  const { error } = await admin
    .from("math_tower_game_state")
    .update({
      round_status: "ROUND_FINISHED",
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
// GAME_FINISHED + quiz_runs.status='FINISHED'. round_opened_at is
// re-stamped to "now" exactly when the new round opens -- this is the
// one shared deadline-origin every participant/presenter computes their
// countdown from (R: 제한시간 시작 기준은 라운드가 공개되는 순간).
export async function advanceRound(
  admin: ReturnType<typeof createAdminClient>,
  runId: string,
  state: MathTowerGameState,
  roundCount: number,
): Promise<{ error?: string }> {
  const isLastRound = state.current_round_index + 1 >= roundCount;
  const now = new Date().toISOString();

  const { error: stateError } = await admin
    .from("math_tower_game_state")
    .update({
      current_round_index: isLastRound ? state.current_round_index : state.current_round_index + 1,
      round_status: isLastRound ? "GAME_FINISHED" : "OPEN",
      round_opened_at: now,
      status_version: state.status_version + 1,
      updated_at: now,
    })
    .eq("run_id", runId)
    .eq("status_version", state.status_version);
  if (stateError) {
    return { error: "라운드 전환에 실패했습니다" };
  }

  if (isLastRound) {
    await admin
      .from("quiz_runs")
      .update({ status: "FINISHED", finished_at: now })
      .eq("id", runId);
  }

  return {};
}
