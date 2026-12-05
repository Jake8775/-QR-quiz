import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { createClient } from "@/lib/supabase/server";

// Same shape as startDevilsPlanRun (participant count check -> flip
// quiz_runs.status), plus one extra step: math_tower_game_state was
// inserted at room-creation time with round_opened_at defaulted to
// "room creation time" (it must be non-null from the start, unlike
// devils-plan's claim-based timing), so starting the run re-stamps it
// to "now" here -- otherwise a room that sat in the lobby a long time
// would open round 1 with an already-expired deadline.
export async function startMathTowerRun(
  supabase: Awaited<ReturnType<typeof createClient>>,
  runId: string,
): Promise<{ error?: string; status?: number }> {
  const { count: participantCount } = await supabase
    .from("participants")
    .select("id", { count: "exact", head: true })
    .eq("run_id", runId);
  if (!participantCount) {
    return { error: "참가자가 없습니다", status: 409 };
  }

  const admin = createAdminClient();

  const { data: run } = await admin
    .from("quiz_runs")
    .select("state_version")
    .eq("id", runId)
    .maybeSingle();
  if (!run) {
    return { error: "not found", status: 404 };
  }

  const { error: runError } = await admin
    .from("quiz_runs")
    .update({
      status: "QUESTION_OPEN",
      started_at: new Date().toISOString(),
      state_version: run.state_version + 1,
    })
    .eq("id", runId);
  if (runError) {
    return { error: "게임 시작에 실패했습니다", status: 500 };
  }

  await admin
    .from("math_tower_game_state")
    .update({ round_opened_at: new Date().toISOString() })
    .eq("run_id", runId);

  return {};
}
