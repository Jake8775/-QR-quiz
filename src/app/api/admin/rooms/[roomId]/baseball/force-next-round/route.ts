import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { advanceRound } from "@/lib/baseballGame/advanceRound";

// Presenter-only: "다음 라운드로" / "최종 순위 보기" -- the second half of
// the two-phase round-end flow guess/route.ts's finishRound starts.
// Unlike devils-plan/cube, baseball has no presenter-initiated "skip
// this round early" concept (a round only ends when someone actually
// wins or times out), so this route only ever advances a round that's
// already ROUND_FINISHED -- it never calls finishRound itself.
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
      { error: "지금은 다음 라운드로 넘길 수 없습니다" },
      { status: 409 },
    );
  }

  const { data: settings } = await supabase
    .from("baseball_settings")
    .select("round_count")
    .eq("run_id", runId)
    .maybeSingle();
  if (!settings) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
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
  if (state.round_status !== "ROUND_FINISHED") {
    return NextResponse.json(
      { error: "아직 다음 라운드로 넘길 수 없습니다" },
      { status: 409 },
    );
  }

  const admin = createAdminClient();
  const result = await advanceRound(admin, runId, state, settings.round_count);
  if (result.error) {
    return NextResponse.json({ error: result.error }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
