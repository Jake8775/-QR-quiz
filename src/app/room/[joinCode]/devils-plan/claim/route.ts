import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveExpiredAttempt } from "@/lib/devilsPlan/resolveExpiredAttempt";

const PARTICIPANT_COOKIE = "qz_participant";

// "정답시도?" button -- first-come-first-served, unlike baseball's seat
// rotation. unique(run_id) on devils_plan_attempt_locks makes
// "delete-expired-then-insert" the same race-serializing trick as
// group_question_locks: whichever of several concurrent inserts lands
// first wins outright (Postgres serializes the unique-constraint
// check), everyone else gets a 23505 conflict.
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
    .from("devils_plan_settings")
    .select("time_limit_seconds")
    .eq("run_id", runId)
    .maybeSingle();
  if (!settings) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const state = await resolveExpiredAttempt(admin, runId);
  if (!state) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  if (state.round_status === "GAME_FINISHED") {
    return NextResponse.json({ error: "게임이 종료되었습니다" }, { status: 409 });
  }
  if (state.round_status === "ROUND_FINISHED") {
    return NextResponse.json(
      { error: "이 라운드는 종료되었습니다. 진행자가 다음 라운드로 넘어가길 기다려주세요" },
      { status: 409 },
    );
  }
  if (state.round_status === "CLAIMED") {
    return NextResponse.json(
      { error: "다른 참가자가 이미 시도 중입니다" },
      { status: 409 },
    );
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + settings.time_limit_seconds * 1000);

  // delete-expired-then-insert-on-conflict: clear any stale lock row
  // first (defensive -- resolveExpiredAttempt above should have already
  // done this via the game_state check, but a lock row could in theory
  // outlive its game_state counterpart if a prior request crashed
  // between the two writes), then try to insert this participant's own.
  await admin
    .from("devils_plan_attempt_locks")
    .delete()
    .eq("run_id", runId)
    .lt("expires_at", now.toISOString());

  const { error: lockError } = await admin.from("devils_plan_attempt_locks").insert({
    run_id: runId,
    holder_participant_id: participant.id,
    round_index: state.current_round_index,
    acquired_at: now.toISOString(),
    expires_at: expiresAt.toISOString(),
  });
  if (lockError) {
    if (lockError.code === "23505") {
      return NextResponse.json(
        { error: "다른 참가자가 이미 시도 중입니다" },
        { status: 409 },
      );
    }
    return NextResponse.json({ error: "시도권 획득에 실패했습니다" }, { status: 500 });
  }

  const { data: updated, error: updateError } = await admin
    .from("devils_plan_game_state")
    .update({
      round_status: "CLAIMED",
      holder_participant_id: participant.id,
      claimed_at: now.toISOString(),
      claim_expires_at: expiresAt.toISOString(),
      status_version: state.status_version + 1,
      updated_at: now.toISOString(),
    })
    .eq("run_id", runId)
    .eq("status_version", state.status_version)
    .eq("round_status", "OPEN")
    .select("run_id")
    .maybeSingle();
  if (updateError || !updated) {
    // Compensate: the lock row was inserted but the game_state CAS lost
    // the race (status moved since we last read it) -- roll back the
    // lock so a stuck "phantom holder" never blocks future attempts.
    await admin
      .from("devils_plan_attempt_locks")
      .delete()
      .eq("run_id", runId)
      .eq("holder_participant_id", participant.id);
    return NextResponse.json(
      { error: "다른 요청과 충돌했습니다. 다시 시도해주세요" },
      { status: 409 },
    );
  }

  return NextResponse.json({ ok: true, expiresAt: expiresAt.toISOString() });
}
