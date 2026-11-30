import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";
import type { CubeGameState } from "./resolveExpiredAttempt";

// Shared by the submit route's correct-answer branch and the
// presenter's forced "다음 문제로" skip -- both make the exact same
// transition: release any held lock, move to the next round_index (or
// flip to GAME_FINISHED/quiz_runs.status=FINISHED on the last round).
// Simpler than devils-plan's advanceRound: there's no "all answer
// combinations consumed" check to make beforehand, since a cube round
// has only one correct number and ends the instant it's found (or is
// force-skipped).
export async function advanceRound(
  admin: ReturnType<typeof createAdminClient>,
  runId: string,
  state: CubeGameState,
  roundCount: number,
): Promise<{ error?: string }> {
  await admin.from("cube_attempt_locks").delete().eq("run_id", runId);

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
