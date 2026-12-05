import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { finishRound } from "@/lib/baseballGame/advanceRound";

// Presenter-only: forces the current round to ROUND_FINISHED even
// though nobody has won it yet (R: 참가자들이 답을 못 맞추고 헤맬 수
// 있으니 진행자가 라운드 강제종료해서 답을 알려줄 수 있게 -- applied
// uniformly across every MATH_GAME sub-game, same as devils-plan's
// force-next-round "skip while still OPEN/CLAIMED" branch). Whoever is
// mid-turn when this fires is NOT penalized -- the turn is just
// dropped, no baseball_guesses row is written for them. This only
// marks the round ROUND_FINISHED (finishRound) so the answer can be
// revealed -- it does NOT advance to the next round; that's still the
// separate force-next-round click.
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
      { error: "지금은 라운드를 종료할 수 없습니다" },
      { status: 409 },
    );
  }

  const { data: state } = await supabase
    .from("baseball_game_state")
    .select(
      "run_id, current_round_index, round_status, current_turn_participant_id, turn_claimed_at, turn_expires_at, status_version",
    )
    .eq("run_id", runId)
    .maybeSingle();
  if (!state) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  if (state.round_status !== "TURN_ACTIVE") {
    return NextResponse.json(
      { error: "지금은 라운드를 종료할 수 없습니다" },
      { status: 409 },
    );
  }

  const admin = createAdminClient();
  const result = await finishRound(admin, runId, state);
  if (result.error) {
    return NextResponse.json({ error: result.error }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
