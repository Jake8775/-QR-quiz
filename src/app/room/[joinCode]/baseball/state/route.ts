import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveExpiredTurn } from "@/lib/baseballGame/resolveExpiredTurn";
import { buildBaseballFinalStandings } from "@/lib/baseballGame/scoreboard";

const PARTICIPANT_COOKIE = "qz_participant";

// Participant poll, 2.5s interval -- lives under /room/[joinCode]/baseball
// (not /api/room/...) for the same qz_participant cookie path-scope
// reason as every other participant-facing route. Kept separate from
// the shared /room/[joinCode]/state route: that one's StateResponse type
// is already full of GROUP-only optional fields and assumes an
// options-based question, neither of which applies here.
export async function GET(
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
  if (!run) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const { data: participant } = await admin
    .from("participants")
    .select("id, nickname, removed_at, removed_reason")
    .eq("participant_session_id", sessionId)
    .eq("run_id", runId)
    .maybeSingle();
  if (!participant) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  if (participant.removed_at) {
    return NextResponse.json({ status: "KICKED", reason: participant.removed_reason ?? null });
  }

  const { data: settings } = await admin
    .from("baseball_settings")
    .select("digit_count, round_count, time_limit_seconds")
    .eq("run_id", runId)
    .maybeSingle();
  if (!settings) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const state = await resolveExpiredTurn(admin, runId);

  const { data: participants } = await admin
    .from("participants")
    .select("id, nickname, seat_number")
    .eq("run_id", runId)
    .not("seat_number", "is", null)
    // seat_number is only assigned at game start, which is already
    // LOBBY-only for kicks -- so no currently-seated participant can
    // ever be removed_at. Kept for defense-in-depth consistency with
    // every other participants read in this codebase.
    .is("removed_at", null)
    .order("seat_number", { ascending: true });
  const nicknameById = new Map((participants ?? []).map((p) => [p.id, p.nickname]));

  // Scoped to the current round only -- guessHistory is a per-round
  // scratch log (R: 2라운드 이상일 때 이전 라운드 시도기록은 CLEAR), not a
  // cumulative one across the whole run (roundResults below is the
  // intentionally cumulative one -- past round winners stay visible).
  const { data: guesses } = await admin
    .from("baseball_guesses")
    .select("round_index, participant_id, guess, strikes, balls, outs, is_timeout, submitted_at")
    .eq("run_id", runId)
    .eq("round_index", state?.current_round_index ?? 0)
    .order("submitted_at", { ascending: true });

  const guessHistory = (guesses ?? []).map((g) => ({
    roundIndex: g.round_index,
    nickname: nicknameById.get(g.participant_id) ?? "알수없음",
    guess: g.guess,
    strikes: g.strikes,
    balls: g.balls,
    outs: g.outs,
    isTimeout: g.is_timeout,
  }));

  const { data: roundResults } = await admin
    .from("baseball_round_results")
    .select("round_index, winner_participant_id")
    .eq("run_id", runId)
    .order("round_index", { ascending: true });

  const roundResultPayload = (roundResults ?? []).map((r) => ({
    roundIndex: r.round_index,
    winnerNickname: r.winner_participant_id
      ? nicknameById.get(r.winner_participant_id) ?? null
      : null,
  }));

  const finalStandings =
    state?.round_status === "GAME_FINISHED"
      ? await buildBaseballFinalStandings(admin, runId, participants ?? [])
      : undefined;

  // Only reveal the answer when the round was force-ended with no
  // winner -- a round that ended because someone actually guessed it
  // already shows that win via roundResults, so revealing the answer
  // too would be redundant (R: 진행자가 강제종료하면 정답을 공개해줄 수
  // 있어야 함, 수식완성/큐브와 동일하게 적용).
  let revealedAnswer: string | null = null;
  const currentRoundHasWinner = (roundResults ?? []).some(
    (r) => r.round_index === (state?.current_round_index ?? 0) && r.winner_participant_id,
  );
  if (state?.round_status === "ROUND_FINISHED" && !currentRoundHasWinner) {
    const { data: answerRow } = await admin
      .from("baseball_round_answers")
      .select("answer")
      .eq("run_id", runId)
      .eq("round_index", state.current_round_index)
      .maybeSingle();
    revealedAnswer = answerRow?.answer ?? null;
  }

  return NextResponse.json({
    status: run.status,
    isMyTurn: state?.current_turn_participant_id === participant.id,
    currentTurnNickname: state?.current_turn_participant_id
      ? nicknameById.get(state.current_turn_participant_id) ?? null
      : null,
    roundStatus: state?.round_status ?? "ROUND_FINISHED",
    turnExpiresAt: state?.turn_expires_at ?? null,
    timeLimitSeconds: settings.time_limit_seconds,
    digitCount: settings.digit_count,
    currentRoundIndex: state?.current_round_index ?? 0,
    roundCount: settings.round_count,
    guessHistory,
    roundResults: roundResultPayload,
    revealedAnswer,
    finalStandings,
  });
}
