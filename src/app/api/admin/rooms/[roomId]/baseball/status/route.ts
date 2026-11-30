import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveExpiredTurn } from "@/lib/baseballGame/resolveExpiredTurn";

const ONLINE_THRESHOLD_MS = 30_000;

// Presenter poll, 1s interval (matches run-status/route.ts's cadence).
// RLS (owner_all on rooms, owner_select on quiz_runs/baseball_* via the
// rooms join) already scopes every query below to this user's own
// rooms, so a non-owner's request simply yields no rows.
export async function GET(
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

  const { data: settings } = await supabase
    .from("baseball_settings")
    .select("digit_count, round_count, time_limit_seconds")
    .eq("run_id", runId)
    .maybeSingle();
  if (!settings) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  // baseball_game_state/baseball_guesses/baseball_round_results only
  // grant the owner SELECT, not direct mutation -- resolveExpiredTurn's
  // writes must go through the admin client, ownership already proven
  // by the RLS-gated reads above.
  const admin = createAdminClient();
  const state = await resolveExpiredTurn(admin, runId);

  // seat_number is only assigned once the game starts (startBaseballRun)
  // -- before that, every row is null, so this must not filter on it
  // (the LOBBY participant list would otherwise always be empty and the
  // "게임 시작" button would never enable). joined_at is the fallback
  // ordering pre-game; seat_number takes over once it's set.
  const { data: participants } = await supabase
    .from("participants")
    .select("id, nickname, last_seen_at, seat_number, joined_at")
    .eq("run_id", runId)
    .order("seat_number", { ascending: true, nullsFirst: false })
    .order("joined_at", { ascending: true });

  const now = Date.now();
  const participantPayload = (participants ?? []).map((p) => ({
    id: p.id,
    nickname: p.nickname,
    seatNumber: p.seat_number,
    online: now - new Date(p.last_seen_at).getTime() < ONLINE_THRESHOLD_MS,
  }));
  const nicknameById = new Map(participantPayload.map((p) => [p.id, p.nickname]));

  const { data: guesses } = await supabase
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

  const { data: roundResults } = await supabase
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

  let finalStandings:
    | { nickname: string; roundWins: number }[]
    | undefined;
  if (state?.round_status === "GAME_FINISHED") {
    const wins = new Map<string, number>();
    for (const p of participantPayload) wins.set(p.id, 0);
    for (const r of roundResults ?? []) {
      if (!r.winner_participant_id) continue;
      wins.set(r.winner_participant_id, (wins.get(r.winner_participant_id) ?? 0) + 1);
    }
    finalStandings = participantPayload
      .map((p) => ({ nickname: p.nickname, roundWins: wins.get(p.id) ?? 0 }))
      .sort((a, b) => b.roundWins - a.roundWins);
  }

  return NextResponse.json({
    status: run.status,
    settings: {
      digitCount: settings.digit_count,
      roundCount: settings.round_count,
      timeLimitSeconds: settings.time_limit_seconds,
    },
    participants: participantPayload,
    currentRoundIndex: state?.current_round_index ?? 0,
    roundStatus: state?.round_status ?? "ROUND_FINISHED",
    currentTurnParticipantId: state?.current_turn_participant_id ?? null,
    currentTurnNickname: state?.current_turn_participant_id
      ? nicknameById.get(state.current_turn_participant_id) ?? null
      : null,
    turnExpiresAt: state?.turn_expires_at ?? null,
    guessHistory,
    roundResults: roundResultPayload,
    finalStandings,
  });
}
