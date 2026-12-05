import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveExpiredRound } from "@/lib/mathTowerGame/resolveExpiredRound";
import { finishRound, advanceRound } from "@/lib/mathTowerGame/advanceRound";

// Presenter-only, used for both halves of the two-click round-end flow
// (R: 진행자가 버튼 눌러야 다음문제로 넘어가거나 최종순위로 가거나 해야된다):
// - round still OPEN: skip it even if combos remain unsolved by anyone.
//   This only marks the round ROUND_FINISHED (finishRound) so every
//   combo can be revealed (R: 매 라운드가 끝나면 모든 조합가능한 블록
//   조합을 공개해야해) -- it does NOT yet move to the next round. Unlike
//   devils-plan, nobody is "mid-attempt" to drop a lock from (R: 락 없는
//   동시제출형).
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
    .from("math_tower_settings")
    .select("round_count")
    .eq("run_id", runId)
    .maybeSingle();
  if (!settings) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const admin = createAdminClient();
  const state = await resolveExpiredRound(admin, runId);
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
