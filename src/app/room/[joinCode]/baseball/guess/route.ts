import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveExpiredTurn } from "@/lib/baseballGame/resolveExpiredTurn";
import { nextSeatParticipantId } from "@/lib/baseballGame/turnOrder";
import { computeStrikeBall } from "@/lib/baseballGame/judge";
import { guessSchema } from "@/lib/validation/baseball";

const PARTICIPANT_COOKIE = "qz_participant";
const requestSchema = z.object({ guess: z.string() });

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

  const body = await request.json().catch(() => null);
  const parsedBody = requestSchema.safeParse(body);
  if (!parsedBody.success) {
    return NextResponse.json({ error: "잘못된 요청입니다" }, { status: 400 });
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
    .from("baseball_settings")
    .select("digit_count, round_count")
    .eq("run_id", runId)
    .maybeSingle();
  if (!settings) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const parsedGuess = guessSchema(settings.digit_count).safeParse(parsedBody.data);
  if (!parsedGuess.success) {
    return NextResponse.json(
      { error: parsedGuess.error.issues[0]?.message ?? "잘못된 입력입니다" },
      { status: 400 },
    );
  }
  const { guess } = parsedGuess.data;

  // The deadline is enforced using server time -- resolveExpiredTurn
  // already converts an expired-but-unsubmitted turn into a timeout
  // before this submission is even looked at, same "server clock, not
  // client" principle as answer/route.ts's closes_at check.
  const state = await resolveExpiredTurn(admin, runId);
  if (!state) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  if (
    state.round_status !== "TURN_ACTIVE" ||
    state.current_turn_participant_id !== participant.id
  ) {
    return NextResponse.json(
      { error: "지금은 제출할 수 없습니다" },
      { status: 409 },
    );
  }

  // Server-only table, zero RLS policies -- only the admin client can
  // ever read the actual answer.
  const { data: answerRow } = await admin
    .from("baseball_round_answers")
    .select("answer")
    .eq("run_id", runId)
    .eq("round_index", state.current_round_index)
    .maybeSingle();
  if (!answerRow) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const result = computeStrikeBall(answerRow.answer, guess);
  const isWin = result.strikes === settings.digit_count;

  const { error: insertError } = await admin.from("baseball_guesses").insert({
    run_id: runId,
    round_index: state.current_round_index,
    participant_id: participant.id,
    guess,
    strikes: result.strikes,
    balls: result.balls,
    outs: result.outs,
  });
  if (insertError) {
    return NextResponse.json({ error: "제출에 실패했습니다" }, { status: 500 });
  }

  if (!isWin) {
    const nextId = await nextSeatParticipantId(admin, runId, participant.id);
    const { error: passError } = await admin
      .from("baseball_game_state")
      .update({
        round_status: "WAITING_TURN",
        current_turn_participant_id: nextId,
        turn_claimed_at: null,
        turn_expires_at: null,
        status_version: state.status_version + 1,
        updated_at: new Date().toISOString(),
      })
      .eq("run_id", runId)
      .eq("status_version", state.status_version);
    if (passError) {
      return NextResponse.json({ error: "차례 전환에 실패했습니다" }, { status: 500 });
    }
    return NextResponse.json({ ok: true, ...result, isWin: false });
  }

  const { error: resultError } = await admin.from("baseball_round_results").insert({
    run_id: runId,
    round_index: state.current_round_index,
    winner_participant_id: participant.id,
  });
  if (resultError) {
    return NextResponse.json({ error: "라운드 결과 저장에 실패했습니다" }, { status: 500 });
  }

  const isLastRound = state.current_round_index + 1 >= settings.round_count;
  const nextTurnHolder = await nextSeatParticipantId(admin, runId, participant.id);

  if (isLastRound) {
    const { error: finishError } = await admin
      .from("baseball_game_state")
      .update({
        round_status: "GAME_FINISHED",
        current_turn_participant_id: null,
        turn_claimed_at: null,
        turn_expires_at: null,
        status_version: state.status_version + 1,
        updated_at: new Date().toISOString(),
      })
      .eq("run_id", runId)
      .eq("status_version", state.status_version);
    if (finishError) {
      return NextResponse.json({ error: "게임 종료 처리에 실패했습니다" }, { status: 500 });
    }
    await admin
      .from("quiz_runs")
      .update({ status: "FINISHED", finished_at: new Date().toISOString() })
      .eq("id", runId);
    return NextResponse.json({ ok: true, ...result, isWin: true, gameFinished: true });
  }

  const { error: nextRoundError } = await admin
    .from("baseball_game_state")
    .update({
      current_round_index: state.current_round_index + 1,
      round_status: "WAITING_TURN",
      current_turn_participant_id: nextTurnHolder,
      turn_claimed_at: null,
      turn_expires_at: null,
      status_version: state.status_version + 1,
      updated_at: new Date().toISOString(),
    })
    .eq("run_id", runId)
    .eq("status_version", state.status_version);
  if (nextRoundError) {
    return NextResponse.json({ error: "다음 라운드 전환에 실패했습니다" }, { status: 500 });
  }

  return NextResponse.json({ ok: true, ...result, isWin: true, gameFinished: false });
}
