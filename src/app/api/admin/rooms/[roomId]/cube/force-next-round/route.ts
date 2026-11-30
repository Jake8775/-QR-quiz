import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveExpiredAttempt } from "@/lib/cubeGame/resolveExpiredAttempt";
import { finishRound, advanceRound } from "@/lib/cubeGame/advanceRound";

// Presenter-only, used for both halves of the two-click round-end flow
// (same pattern as devils-plan's force-next-round):
// - round still OPEN/CLAIMED: skip it even though the correct answer
//   hasn't been found yet. Whoever is mid-attempt when this fires is
//   NOT penalized -- their lock is just dropped, no cube_attempts row
//   is written for them. This only marks the round ROUND_FINISHED
//   (finishRound) -- does NOT move to the next round yet, and
//   correct_answer is never revealed (R4 holds through round end too).
// - round already ROUND_FINISHED: the presenter is now clicking
//   "다음 라운드로" / "최종 순위 보기" -- actually advance (advanceRound).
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
    .from("cube_settings")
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
