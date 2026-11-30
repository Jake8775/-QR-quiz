import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { createClient } from "@/lib/supabase/server";

// Much simpler than startBaseballRun: first-come-first-served has no
// seat order to assign, and devils_plan_game_state was already
// initialized to round_status='OPEN' at room-creation time
// (createDevilsPlanRoomAction), so starting the run is just flipping
// quiz_runs.status the same way every other mode's start does
// (re-interpreted here as "game in progress" -- no run_questions row
// is ever created for this mode).
export async function startDevilsPlanRun(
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

  return {};
}
