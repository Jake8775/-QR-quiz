import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveExpiredAttempt } from "@/lib/devilsPlan/resolveExpiredAttempt";
import { buildDevilsPlanStandings } from "@/lib/devilsPlan/scoreboard";

const ONLINE_THRESHOLD_MS = 30_000;

// Presenter poll, 1s interval (matches baseball/status's cadence).
// RLS (owner_all on rooms, owner_select on quiz_runs/devils_plan_* via
// the rooms join) already scopes every query below to this user's own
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
    .from("devils_plan_settings")
    .select("round_count, time_limit_seconds, correct_points, wrong_points")
    .eq("run_id", runId)
    .maybeSingle();
  if (!settings) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  // devils_plan_game_state/devils_plan_round_answers/devils_plan_attempts
  // only grant the owner SELECT (round_answers grants nothing at all --
  // zero RLS), so resolveExpiredAttempt's writes and the round-answer
  // reads below must go through the admin client.
  const admin = createAdminClient();
  const state = await resolveExpiredAttempt(admin, runId);

  const { data: participants } = await supabase
    .from("participants")
    .select("id, nickname, last_seen_at")
    .eq("run_id", runId)
    .order("joined_at", { ascending: true });

  const now = Date.now();
  const participantPayload = (participants ?? []).map((p) => ({
    id: p.id,
    nickname: p.nickname,
    online: now - new Date(p.last_seen_at).getTime() < ONLINE_THRESHOLD_MS,
  }));
  const nicknameById = new Map(participantPayload.map((p) => [p.id, p.nickname]));

  const currentRoundIndex = state?.current_round_index ?? 0;

  const { data: round } = await admin
    .from("devils_plan_rounds")
    .select("terms, target_number")
    .eq("run_id", runId)
    .eq("round_index", currentRoundIndex)
    .maybeSingle();

  const { data: roundAnswers } = await admin
    .from("devils_plan_round_answers")
    .select("display_expression, cell_index_options, consumed_at, consumed_by_participant_id")
    .eq("run_id", runId)
    .eq("round_index", currentRoundIndex);

  const totalAnswerCount = roundAnswers?.length ?? 0;
  // Most-recently-found first (R: 시도 목록/맞힌 정답은 최신이 위로 쌓여야
  // 함, 다른 수학게임 모드와 동일 기준) -- consumed_at is only set once,
  // at the moment a combo is revealed, so sorting by it descending is
  // exactly "last found first".
  const revealedCombos = (roundAnswers ?? [])
    .filter((a) => a.consumed_at)
    .sort((a, b) => (b.consumed_at! > a.consumed_at! ? 1 : -1))
    .map((a) => ({
      displayExpression: a.display_expression,
      cellIndexOptions: a.cell_index_options,
      foundByNickname: a.consumed_by_participant_id
        ? nicknameById.get(a.consumed_by_participant_id) ?? null
        : null,
    }));
  const remainingAnswerCount = totalAnswerCount - revealedCombos.length;

  // Only populated once the round is ROUND_FINISHED (either naturally,
  // every combo consumed -- in which case this is always empty -- or by
  // a presenter skip while combos remained) -- never exposed while the
  // round is still OPEN/CLAIMED, since that would leak the secret
  // answer set mid-round (R: 참가자가 포기하면 못 푼 정답을 볼 수 있게, but
  // only once the round has actually ended).
  const unsolvedCombos =
    state?.round_status === "ROUND_FINISHED"
      ? (roundAnswers ?? [])
          .filter((a) => !a.consumed_at)
          .map((a) => ({ displayExpression: a.display_expression }))
      : [];

  // Scoped to the current round only -- attemptHistory is a per-round
  // scratch log (R: 2라운드 이상일 때 이전 라운드 시도기록은 CLEAR), not a
  // cumulative one across the whole run.
  const { data: attempts } = await supabase
    .from("devils_plan_attempts")
    .select("round_index, participant_id, display_expression, result, points_delta, submitted_at")
    .eq("run_id", runId)
    .eq("round_index", currentRoundIndex)
    .order("submitted_at", { ascending: true });

  const attemptHistory = (attempts ?? []).map((a) => ({
    roundIndex: a.round_index,
    nickname: nicknameById.get(a.participant_id) ?? "알수없음",
    displayExpression: a.display_expression,
    result: a.result,
    pointsDelta: a.points_delta,
  }));

  const standings = await buildDevilsPlanStandings(admin, runId, participantPayload);
  const finalStandings = state?.round_status === "GAME_FINISHED" ? standings : undefined;

  return NextResponse.json({
    status: run.status,
    settings: {
      roundCount: settings.round_count,
      timeLimitSeconds: settings.time_limit_seconds,
      correctPoints: settings.correct_points,
      wrongPoints: settings.wrong_points,
    },
    participants: participantPayload,
    currentRoundIndex,
    roundStatus: state?.round_status ?? "OPEN",
    holderNickname: state?.holder_participant_id
      ? nicknameById.get(state.holder_participant_id) ?? null
      : null,
    claimExpiresAt: state?.claim_expires_at ?? null,
    terms: round?.terms ?? null,
    targetNumber: round?.target_number ?? null,
    totalAnswerCount,
    remainingAnswerCount,
    revealedCombos,
    unsolvedCombos,
    attemptHistory,
    standings,
    finalStandings,
  });
}
