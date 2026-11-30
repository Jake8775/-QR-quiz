import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { nextSeatParticipantId } from "@/lib/baseballGame/turnOrder";
import { buildActiveTurnFields } from "@/lib/baseballGame/turnAssignment";

// Unlike group mode's lock force-release (pre-game-start only), this
// must work mid-game: even though every turn starts TURN_ACTIVE with
// its own deadline now, that deadline is still a few seconds away at
// worst, and the presenter may want to skip a stuck/offline seat
// sooner than that (see the plan's §0.5 note).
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
  if (!run) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  if (run.status !== "QUESTION_OPEN") {
    return NextResponse.json(
      { error: "지금은 차례를 넘길 수 없습니다" },
      { status: 409 },
    );
  }

  const { data: state } = await supabase
    .from("baseball_game_state")
    .select("run_id, round_status, current_round_index, current_turn_participant_id, status_version")
    .eq("run_id", runId)
    .maybeSingle();
  if (!state || !state.current_turn_participant_id) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  if (state.round_status === "GAME_FINISHED") {
    return NextResponse.json(
      { error: "게임이 이미 종료되었습니다" },
      { status: 409 },
    );
  }

  const admin = createAdminClient();

  const { data: settings } = await admin
    .from("baseball_settings")
    .select("time_limit_seconds")
    .eq("run_id", runId)
    .maybeSingle();
  if (!settings) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  await admin.from("baseball_guesses").insert({
    run_id: runId,
    round_index: state.current_round_index,
    participant_id: state.current_turn_participant_id,
    is_timeout: true,
  });

  const nextId = await nextSeatParticipantId(
    admin,
    runId,
    state.current_turn_participant_id,
  );

  const { data: updated, error: updateError } = await admin
    .from("baseball_game_state")
    .update({
      ...buildActiveTurnFields(nextId, settings.time_limit_seconds),
      status_version: state.status_version + 1,
      updated_at: new Date().toISOString(),
    })
    .eq("run_id", runId)
    .eq("status_version", state.status_version)
    .select("run_id")
    .maybeSingle();
  if (updateError || !updated) {
    return NextResponse.json(
      { error: "다른 요청과 충돌했습니다. 다시 시도해주세요" },
      { status: 409 },
    );
  }

  return NextResponse.json({ ok: true });
}
