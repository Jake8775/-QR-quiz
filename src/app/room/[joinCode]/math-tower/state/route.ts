import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveExpiredRound } from "@/lib/mathTowerGame/resolveExpiredRound";
import { buildMathTowerStandings } from "@/lib/mathTowerGame/scoreboard";
import { buildMathTowerTeamTotals } from "@/lib/mathTowerGame/teamTotals";
import {
  fetchRoundProgressRows,
  participantSolvedCombos,
  teamSolvedCombos,
  haveAllParticipantsFinished,
  haveAllTeamsFinished,
} from "@/lib/mathTowerGame/progress";

const PARTICIPANT_COOKIE = "qz_participant";

// Participant poll, 2.5s interval -- lives under /room/[joinCode]/math-tower
// (not /api/room/...) for the same qz_participant cookie path-scope
// reason as every other participant-facing route. Unlike devils-plan's
// state route, there is no isMyTurn/holderNickname/claimExpiresAt --
// nobody holds a turn in this game (R: 락 없는 동시제출형, 모두가 항상
// 제출 가능).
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
    .select("id, nickname, group_id, removed_at, removed_reason")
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
    .from("math_tower_settings")
    .select("round_count, time_limit_seconds")
    .eq("run_id", runId)
    .maybeSingle();
  if (!settings) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const state = await resolveExpiredRound(admin, runId);
  const currentRoundIndex = state?.current_round_index ?? 0;
  const isTeamMode = participant.group_id !== null;

  const { data: round } = await admin
    .from("math_tower_rounds")
    .select("blocks, layer_count, target_number")
    .eq("run_id", runId)
    .eq("round_index", currentRoundIndex)
    .maybeSingle();

  const { data: roundAnswers } = await admin
    .from("math_tower_round_answers")
    .select("id, display_expression, block_index_options")
    .eq("run_id", runId)
    .eq("round_index", currentRoundIndex);

  const totalAnswerCount = roundAnswers?.length ?? 0;
  const displayExpressionByAnswerId = new Map(
    (roundAnswers ?? []).map((a) => [a.id, a.display_expression]),
  );

  const progressRows = await fetchRoundProgressRows(admin, runId, currentRoundIndex);
  // mySolvedCombos/teamSolvedCombos only ever reveal the VIEWER's own
  // (or own team's) solved combos -- always safe to show mid-round,
  // since this participant already knows those expressions (they
  // submitted them).
  const mySolvedCombos = isTeamMode
    ? teamSolvedCombos(progressRows, participant.group_id!, displayExpressionByAnswerId)
    : participantSolvedCombos(progressRows, participant.id, displayExpressionByAnswerId);

  // allSolved: has this participant (or, in team mode, their team) found
  // every one of this round's totalAnswerCount combos -- reuses the same
  // haveAllParticipantsFinished/haveAllTeamsFinished helpers the submit
  // route's end-condition(B) check and its own guard already use, just
  // scoped to this one viewer's key (R: 다 맞춘 참가자/팀 판별, 팀전은 팀
  // 기준).
  const allSolved = isTeamMode
    ? haveAllTeamsFinished(progressRows, [participant.group_id!], totalAnswerCount)
    : haveAllParticipantsFinished(progressRows, [participant.id], totalAnswerCount);

  const roundOver = state?.round_status === "ROUND_FINISHED";

  // Only populated once the round has actually ended -- every combo is
  // revealed to everyone regardless of who solved what (R: 라운드 종료시
  // 모든 정답 조합을 전원에게 공개). `solved` is scoped to THIS viewer (or
  // their team) -- unlike the presenter's shared status route, every
  // participant has a different "내가 맞춘 것" set, so this field only
  // makes sense on the per-viewer route (R: 참가자마다 맞추고 못맞춘게
  // 다르니까 참가자 화면에서만 색 구분).
  const mySolvedAnswerIds = new Set(mySolvedCombos.map((c) => c.answerId));
  const allCombos = roundOver
    ? (roundAnswers ?? []).map((a) => ({
        displayExpression: a.display_expression,
        solved: mySolvedAnswerIds.has(a.id),
        // Added alongside devils-plan state route's identical
        // cellIndexOptions field -- block-shape re-rendering on the
        // participant screen itself is out of scope for this change,
        // but the field is included here so the shape stays consistent
        // with the presenter route's allCombos.
        blockIndexOptions: a.block_index_options,
      }))
    : [];

  const { data: participants } = await admin
    .from("participants")
    .select("id, nickname")
    .eq("run_id", runId)
    .is("removed_at", null);
  const nicknameById = new Map((participants ?? []).map((p) => [p.id, p.nickname]));

  // Unlike mySolvedCombos above, attemptHistory shows EVERYONE's
  // submissions (including other participants'/teams' own expressions)
  // -- since combos here are never consumed (R: 참가자/팀별 독립 진행),
  // leaking that before the round ends would let anyone just copy
  // another participant's correct expression for free points (R:
  // 라운드마다... 시도기록이 보이면 안된다). Scoped to the current round
  // only even once revealed -- a per-round scratch log, not cumulative
  // across the whole run (same convention as every other brain game).
  let attemptHistory: {
    roundIndex: number;
    nickname: string;
    displayExpression: string;
    result: "CORRECT" | "WRONG";
    pointsDelta: number;
  }[] = [];
  if (roundOver) {
    const { data: attempts } = await admin
      .from("math_tower_attempts")
      .select("round_index, participant_id, display_expression, result, points_delta, submitted_at")
      .eq("run_id", runId)
      .eq("round_index", currentRoundIndex)
      .order("submitted_at", { ascending: true });
    attemptHistory = (attempts ?? []).map((a) => ({
      roundIndex: a.round_index,
      nickname: nicknameById.get(a.participant_id) ?? "알수없음",
      displayExpression: a.display_expression,
      result: a.result,
      pointsDelta: a.points_delta,
    }));
  }

  // standings/teamTotals computed every poll (not just at
  // GAME_FINISHED) so an in-progress live leaderboard can render during
  // QUESTION_OPEN too -- finalStandings/finalTeamTotals stay the
  // GAME_FINISHED-only fields the winner banner relies on.
  const standings = isTeamMode ? [] : await buildMathTowerStandings(admin, runId, participants ?? []);
  const teamTotals = isTeamMode ? await buildMathTowerTeamTotals(admin, runId) : [];
  const finalStandings = state?.round_status === "GAME_FINISHED" ? standings : undefined;
  const finalTeamTotals = state?.round_status === "GAME_FINISHED" ? teamTotals : undefined;

  return NextResponse.json({
    status: run.status,
    isTeamMode,
    myGroupId: participant.group_id,
    roundStatus: state?.round_status ?? "OPEN",
    roundOpenedAt: state?.round_opened_at ?? null,
    timeLimitSeconds: settings.time_limit_seconds,
    currentRoundIndex,
    roundCount: settings.round_count,
    blocks: round?.blocks ?? null,
    layerCount: round?.layer_count ?? null,
    targetNumber: round?.target_number ?? null,
    totalAnswerCount,
    mySolvedCount: mySolvedCombos.length,
    mySolvedCombos,
    allSolved,
    allCombos,
    attemptHistory,
    standings: isTeamMode ? undefined : standings,
    teamTotals: isTeamMode ? teamTotals : undefined,
    finalStandings,
    finalTeamTotals,
  });
}
