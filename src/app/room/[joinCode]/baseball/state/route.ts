import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveExpiredTurn } from "@/lib/baseballGame/resolveExpiredTurn";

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
    .select("id, nickname")
    .eq("participant_session_id", sessionId)
    .eq("run_id", runId)
    .maybeSingle();
  if (!participant) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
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
    .order("seat_number", { ascending: true });
  const nicknameById = new Map((participants ?? []).map((p) => [p.id, p.nickname]));

  const { data: guesses } = await admin
    .from("baseball_guesses")
    .select("round_index, participant_id, guess, strikes, balls, outs, is_timeout, submitted_at")
    .eq("run_id", runId)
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

  let finalStandings: { nickname: string; roundWins: number }[] | undefined;
  if (state?.round_status === "GAME_FINISHED") {
    const wins = new Map<string, number>();
    for (const p of participants ?? []) wins.set(p.id, 0);
    for (const r of roundResults ?? []) {
      if (!r.winner_participant_id) continue;
      wins.set(r.winner_participant_id, (wins.get(r.winner_participant_id) ?? 0) + 1);
    }
    finalStandings = (participants ?? [])
      .map((p) => ({ nickname: p.nickname, roundWins: wins.get(p.id) ?? 0 }))
      .sort((a, b) => b.roundWins - a.roundWins);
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
    finalStandings,
  });
}
