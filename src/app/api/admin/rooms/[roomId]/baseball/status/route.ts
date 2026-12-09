import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveExpiredTurn } from "@/lib/baseballGame/resolveExpiredTurn";
import { buildBaseballFinalStandings } from "@/lib/baseballGame/scoreboard";
import { buildBaseballTeamScores } from "@/lib/baseballGame/teamScoreboard";

const ONLINE_THRESHOLD_MS = 30_000;
// LOBBY-display-only filter (see run-status/route.ts's identical
// constant for the full rationale) -- a closed-tab participant simply
// disappears from the lobby grid, never from the DB row, and reappears
// on the very next poll if they reconnect.
const LOBBY_STALE_HIDE_MS = 120_000;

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
    .select("id, status, team_mode")
    .eq("id", runId)
    .maybeSingle();
  if (!run) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  // Driven by this room's own quiz_runs.team_mode now (R: 방을 만들
  // 때마다 개인전/팀전을 다시 선택할 수 있게) rather than
  // quizzes.math_game_team_mode, which only ever reflected the mode
  // this content was first created under.
  const isTeamMode = run.team_mode === true;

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
    // Kicked participants must never resurface anywhere -- lobby list,
    // seat order, standings.
    .is("removed_at", null)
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
  // LOBBY-only display filter -- standings/guessHistory/roundResults
  // below all resolve nicknames from the FULL nicknameById (a stale-but-
  // not-removed participant's past guesses must still show their name),
  // only the lobby grid response itself hides a stale participant.
  const lobbyParticipantPayload = (participants ?? [])
    .filter((p) => now - new Date(p.last_seen_at).getTime() < LOBBY_STALE_HIDE_MS)
    .map((p) => ({
      id: p.id,
      nickname: p.nickname,
      seatNumber: p.seat_number,
      online: now - new Date(p.last_seen_at).getTime() < ONLINE_THRESHOLD_MS,
    }));

  // Scoped to the current round only -- guessHistory is a per-round
  // scratch log (R: 2라운드 이상일 때 이전 라운드 시도기록은 CLEAR), not a
  // cumulative one across the whole run (roundResults below is the
  // intentionally cumulative one -- past round winners stay visible).
  const { data: guesses } = await supabase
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

  // Always computed (not just at GAME_FINISHED) so the presenter can see
  // a running leaderboard between rounds too, same as cube/devils-plan's
  // `standings` -- it was previously only ever sent as `finalStandings`
  // at the very end, so mid-game the presenter's screen showed round
  // wins with no ranking at all (R: 라운드 사이에 순위 안보여주는게 의도된
  // 설계인가?).
  const standings = await buildBaseballFinalStandings(admin, runId, participantPayload);
  const finalStandings = state?.round_status === "GAME_FINISHED" ? standings : undefined;
  // Team mode only -- an individual-mode run has no groups rows, so
  // buildBaseballTeamScores comes back [] in that case; coerced to
  // undefined here (not just left as []) so the lobby client's truthy
  // check on teamScores doesn't render an empty "팀 순위" section for
  // every ordinary individual-mode game.
  const teamScoresResult =
    state?.round_status === "GAME_FINISHED"
      ? await buildBaseballTeamScores(admin, runId)
      : [];
  const teamScores = teamScoresResult.length > 0 ? teamScoresResult : undefined;

  // Only reveal the answer when the round was force-ended with no
  // winner -- see the participant-facing state route's identical
  // comment for why (R: 진행자가 강제종료하면 정답을 공개해줄 수 있어야
  // 함, 수식완성/큐브와 동일하게 적용).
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
    isTeamMode,
    settings: {
      digitCount: settings.digit_count,
      roundCount: settings.round_count,
      timeLimitSeconds: settings.time_limit_seconds,
    },
    participants: run.status === "LOBBY" ? lobbyParticipantPayload : participantPayload,
    currentRoundIndex: state?.current_round_index ?? 0,
    roundStatus: state?.round_status ?? "ROUND_FINISHED",
    currentTurnParticipantId: state?.current_turn_participant_id ?? null,
    currentTurnNickname: state?.current_turn_participant_id
      ? nicknameById.get(state.current_turn_participant_id) ?? null
      : null,
    turnExpiresAt: state?.turn_expires_at ?? null,
    guessHistory,
    roundResults: roundResultPayload,
    revealedAnswer,
    standings,
    finalStandings,
    teamScores,
  });
}
