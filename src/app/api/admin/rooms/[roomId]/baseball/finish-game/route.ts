import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { casUpdateGameState } from "@/lib/baseballGame/casUpdateGameState";

// Presenter-only: the second click of the two-phase last-round-end
// flow (R: 마지막 문제 맞추면 진행자가 순위보기 버튼 눌러야 순위를 봐야지,
// applied uniformly across every MATH_GAME sub-game). guess/route.ts's
// last-round branch only marks ROUND_FINISHED; this is what actually
// flips quiz_runs.status to FINISHED so the presenter's and every
// participant's screen moves on to the final standings.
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
      { error: "지금은 게임을 종료할 수 없습니다" },
      { status: 409 },
    );
  }

  const { data: state } = await supabase
    .from("baseball_game_state")
    .select("run_id, round_status, status_version")
    .eq("run_id", runId)
    .maybeSingle();
  if (!state) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  if (state.round_status !== "ROUND_FINISHED") {
    return NextResponse.json(
      { error: "아직 게임을 종료할 수 없습니다" },
      { status: 409 },
    );
  }

  const admin = createAdminClient();

  const result = await casUpdateGameState(admin, runId, state.status_version, () => ({
    round_status: "GAME_FINISHED",
  }));
  if (!result.ok) {
    return NextResponse.json(
      { error: "다른 요청과 충돌했습니다. 다시 시도해주세요" },
      { status: 409 },
    );
  }

  await admin
    .from("quiz_runs")
    .update({ status: "FINISHED", finished_at: new Date().toISOString() })
    .eq("id", runId);

  return NextResponse.json({ ok: true });
}
