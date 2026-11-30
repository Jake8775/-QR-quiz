import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveExpiredAttempt } from "@/lib/devilsPlan/resolveExpiredAttempt";
import { finishRound, advanceRound } from "@/lib/devilsPlan/advanceRound";

// Presenter-only, used for both halves of the two-click round-end flow
// (R: 진행자가 버튼 눌러야 다음문제로 넘어가거나 최종순위로 가거나 해야된다):
// - round still OPEN/CLAIMED: skip it even if answers remain unconsumed.
//   Unlike a timeout, whoever is mid-attempt when this fires is NOT
//   penalized (R8, confirmed with the user) -- their lock is just
//   dropped, no devils_plan_attempts row is written for them. This only
//   marks the round ROUND_FINISHED (finishRound) so its unsolved combos
//   can be shown (R: 참가자가 포기하면 못 푼 정답을 볼 수 있게) -- it does
//   NOT yet move to the next round.
// - round already ROUND_FINISHED: the presenter has seen the reveal and
//   is now clicking "다음 라운드로" / "최종 순위 보기" -- actually advance
//   (advanceRound) to the next round_index or GAME_FINISHED.
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ roomId: string }> },
) {
  const { roomId } = await params;
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const { data: room } = await supabase
    .from("rooms")
    .select("id, active_run_id")
    .eq("id", roomId)
    .maybeSingle();
  if (!room || !room.active_run_id) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  const runId = room.active_run_id;

  const { data: run } = await supabase
    .from("quiz_runs")
    .select("id, status")
    .eq("id", runId)
    .maybeSingle();
  if (!run || run.status !== "QUESTION_OPEN") {
    return NextResponse.json(
      { error: "지금은 다음 문제로 넘길 수 없습니다" },
      { status: 409 },
    );
  }

  const { data: settings } = await supabase
    .from("devils_plan_settings")
    .select("round_count")
    .eq("run_id", runId)
    .maybeSingle();
  if (!settings) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const admin = createAdminClient();
  const state = await resolveExpiredAttempt(admin, runId);
  if (!state) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  if (state.round_status === "GAME_FINISHED") {
    return NextResponse.json(
      { error: "게임이 이미 종료되었습니다" },
      { status: 409 },
    );
  }

  const result =
    state.round_status === "ROUND_FINISHED"
      ? await advanceRound(admin, runId, state, settings.round_count)
      : await finishRound(admin, runId, state);
  if (result.error) {
    return NextResponse.json({ error: result.error }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
