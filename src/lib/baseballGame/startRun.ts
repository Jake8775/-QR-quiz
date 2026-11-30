import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { createClient } from "@/lib/supabase/server";
import { buildActiveTurnFields } from "./turnAssignment";

// Assigns seat_number 0..N-1 by join order (one-time, at game start --
// never re-derived afterward, see turnOrder.ts), points
// baseball_game_state at seat 0 for the first turn (TURN_ACTIVE,
// deadline running immediately -- no separate "정답시도?" claim step),
// then flips quiz_runs.status to QUESTION_OPEN the same way
// openQuestion() does for every other mode (re-interpreted here as
// "game in progress" -- see the plan's state-machine note; no
// run_questions row is ever created for this mode).
export async function startBaseballRun(
  supabase: Awaited<ReturnType<typeof createClient>>,
  runId: string,
): Promise<{ error?: string; status?: number }> {
  const { data: participants } = await supabase
    .from("participants")
    .select("id")
    .eq("run_id", runId)
    .order("joined_at", { ascending: true });
  if (!participants || participants.length === 0) {
    return { error: "참가자가 없습니다", status: 409 };
  }

  const admin = createAdminClient();

  for (let i = 0; i < participants.length; i++) {
    const { error } = await admin
      .from("participants")
      .update({ seat_number: i })
      .eq("id", participants[i].id);
    if (error) {
      return { error: "참가자 순서 배정에 실패했습니다", status: 500 };
    }
  }

  const { data: run } = await admin
    .from("quiz_runs")
    .select("state_version")
    .eq("id", runId)
    .maybeSingle();
  if (!run) {
    return { error: "not found", status: 404 };
  }

  const { data: settings } = await admin
    .from("baseball_settings")
    .select("time_limit_seconds")
    .eq("run_id", runId)
    .maybeSingle();
  if (!settings) {
    return { error: "not found", status: 404 };
  }

  const { error: stateError } = await admin
    .from("baseball_game_state")
    .update({
      ...buildActiveTurnFields(participants[0].id, settings.time_limit_seconds),
      updated_at: new Date().toISOString(),
    })
    .eq("run_id", runId);
  if (stateError) {
    return { error: "게임 시작에 실패했습니다", status: 500 };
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
