import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveExpiredTurn } from "@/lib/baseballGame/resolveExpiredTurn";

const PARTICIPANT_COOKIE = "qz_participant";

// "정답시도?" button -- claims the turn lock via a CAS update on
// baseball_game_state (same pattern as groups' status_version CAS,
// src/app/api/admin/rooms/[roomId]/groups/[groupId]/confirm/route.ts).
// Only the currently-seated participant can succeed; a 0-row update
// means someone else raced ahead (or the state moved since this
// participant last polled).
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ joinCode: string }> },
) {
  const { joinCode } = await params;
  const cookieStore = await cookies();
  const sessionId = cookieStore.get(PARTICIPANT_COOKIE)?.value;
  if (!sessionId) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();

  const { data: room } = await admin
    .from("rooms")
    .select("active_run_id")
    .eq("public_join_code", joinCode)
    .maybeSingle();
  if (!room || !room.active_run_id) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  const runId = room.active_run_id;

  const { data: run } = await admin
    .from("quiz_runs")
    .select("id, status")
    .eq("id", runId)
    .maybeSingle();
  if (!run || run.status !== "QUESTION_OPEN") {
    return NextResponse.json(
      { error: "지금은 정답을 시도할 수 없습니다" },
      { status: 409 },
    );
  }

  const { data: participant } = await admin
    .from("participants")
    .select("id")
    .eq("participant_session_id", sessionId)
    .eq("run_id", runId)
    .maybeSingle();
  if (!participant) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const { data: settings } = await admin
    .from("baseball_settings")
    .select("time_limit_seconds")
    .eq("run_id", runId)
    .maybeSingle();
  if (!settings) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const state = await resolveExpiredTurn(admin, runId);
  if (!state) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  if (state.round_status === "GAME_FINISHED") {
    return NextResponse.json({ error: "게임이 종료되었습니다" }, { status: 409 });
  }
  if (state.current_turn_participant_id !== participant.id) {
    return NextResponse.json(
      { error: "지금은 내 차례가 아닙니다" },
      { status: 403 },
    );
  }
  if (state.round_status !== "WAITING_TURN") {
    return NextResponse.json(
      { error: "이미 시도가 진행 중입니다" },
      { status: 409 },
    );
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + settings.time_limit_seconds * 1000);

  const { data: updated, error: updateError } = await admin
    .from("baseball_game_state")
    .update({
      round_status: "TURN_ACTIVE",
      turn_claimed_at: now.toISOString(),
      turn_expires_at: expiresAt.toISOString(),
      status_version: state.status_version + 1,
      updated_at: now.toISOString(),
    })
    .eq("run_id", runId)
    .eq("status_version", state.status_version)
    .eq("round_status", "WAITING_TURN")
    .select("run_id")
    .maybeSingle();
  if (updateError || !updated) {
    return NextResponse.json(
      { error: "다른 요청과 충돌했습니다. 다시 시도해주세요" },
      { status: 409 },
    );
  }

  return NextResponse.json({ ok: true, expiresAt: expiresAt.toISOString() });
}
