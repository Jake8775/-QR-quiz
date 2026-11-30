import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveExpiredAttempt } from "@/lib/cubeGame/resolveExpiredAttempt";
import { advanceRound } from "@/lib/cubeGame/advanceRound";
import { cubeGuessSchema } from "@/lib/validation/cubeGame";

const PARTICIPANT_COOKIE = "qz_participant";

// Simpler than devils-plan's submit route: a cube round has exactly one
// correct answer, so there's no "consume one of several combos, check
// if any remain" step -- a correct guess always ends the round
// immediately, a wrong guess never does. correct_answer is read only
// through the admin client from cube_round_secrets and is never placed
// in the response body (R4).
export async function POST(
  request: Request,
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
      { error: "지금은 답을 제출할 수 없습니다" },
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
    .from("cube_settings")
    .select("round_count, correct_points, wrong_points")
    .eq("run_id", runId)
    .maybeSingle();
  if (!settings) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  // resolveExpiredAttempt first -- same "server clock, not client"
  // deadline-enforcement principle as every other polling-based mode.
  const state = await resolveExpiredAttempt(admin, runId);
  if (!state) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  if (state.round_status !== "CLAIMED" || state.holder_participant_id !== participant.id) {
    return NextResponse.json(
      { error: "지금은 제출할 수 없습니다" },
      { status: 409 },
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = cubeGuessSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "잘못된 입력입니다" },
      { status: 400 },
    );
  }
  const { submittedValue } = parsed.data;

  const { data: secret } = await admin
    .from("cube_round_secrets")
    .select("correct_answer")
    .eq("run_id", runId)
    .eq("round_index", state.current_round_index)
    .maybeSingle();
  if (!secret) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const isCorrect = submittedValue === secret.correct_answer;
  const pointsDelta = isCorrect ? settings.correct_points : settings.wrong_points;

  const { error: attemptError } = await admin.from("cube_attempts").insert({
    run_id: runId,
    round_index: state.current_round_index,
    participant_id: participant.id,
    submitted_value: submittedValue,
    result: isCorrect ? "CORRECT" : "WRONG",
    points_delta: pointsDelta,
  });
  if (attemptError) {
    return NextResponse.json({ error: "제출에 실패했습니다" }, { status: 500 });
  }

  await admin
    .from("cube_attempt_locks")
    .delete()
    .eq("run_id", runId)
    .eq("holder_participant_id", participant.id);

  if (isCorrect) {
    const result = await advanceRound(admin, runId, state, settings.round_count);
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: 500 });
    }
    return NextResponse.json({ ok: true, correct: true, pointsDelta });
  }

  // Wrong answer: the round stays open -- reopen the lock for the next
  // claimant (same person may immediately re-claim too). CAS -- if this
  // races with another resolver, the 0-row outcome is fine to ignore
  // since the state is already correct either way.
  await admin
    .from("cube_game_state")
    .update({
      round_status: "OPEN",
      holder_participant_id: null,
      claimed_at: null,
      claim_expires_at: null,
      status_version: state.status_version + 1,
      updated_at: new Date().toISOString(),
    })
    .eq("run_id", runId)
    .eq("status_version", state.status_version);

  return NextResponse.json({ ok: true, correct: false, pointsDelta });
}
