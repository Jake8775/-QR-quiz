import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveExpiredAttempt } from "@/lib/devilsPlan/resolveExpiredAttempt";
import { buildDevilsPlanStandings } from "@/lib/devilsPlan/scoreboard";

const PARTICIPANT_COOKIE = "qz_participant";

// Participant poll, 2.5s interval -- lives under /room/[joinCode]/devils-plan
// (not /api/room/...) for the same qz_participant cookie path-scope
// reason as every other participant-facing route.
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
    .from("devils_plan_settings")
    .select("round_count, time_limit_seconds")
    .eq("run_id", runId)
    .maybeSingle();
  if (!settings) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const state = await resolveExpiredAttempt(admin, runId);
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

  const { data: participants } = await admin
    .from("participants")
    .select("id, nickname")
    .eq("run_id", runId)
    .is("removed_at", null);
  const nicknameById = new Map((participants ?? []).map((p) => [p.id, p.nickname]));

  const totalAnswerCount = roundAnswers?.length ?? 0;
  // foundByNickname is public once a combo is revealed -- the presenter
  // dashboard already shows it and the standings list already names
  // everyone, so there's no reason to withhold it here (participants
  // read the presenter's screen just as much as their own, R: 참가자도
  // 진행자 화면을 본다 -- the two must show the same information).
  // Most-recently-found first (R: 시도 목록/맞힌 정답은 최신이 위로 쌓여야
  // 함, 다른 수학게임 모드와 동일 기준).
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

  // See status/route.ts's identical field for the full rationale --
  // only populated once the round has actually ended (ROUND_FINISHED),
  // never while still OPEN/CLAIMED.
  const unsolvedCombos =
    state?.round_status === "ROUND_FINISHED"
      ? (roundAnswers ?? [])
          .filter((a) => !a.consumed_at)
          .map((a) => ({
            displayExpression: a.display_expression,
            // See status/route.ts's identical field -- lets the
            // presenter-facing grid (which participants watch too)
            // highlight which cells an unsolved combo occupies.
            cellIndexOptions: a.cell_index_options,
          }))
      : [];

  // Scoped to the current round only -- attemptHistory is a per-round
  // scratch log (R: 2라운드 이상일 때 이전 라운드 시도기록은 CLEAR), not a
  // cumulative one across the whole run.
  const { data: attempts } = await admin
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

  // standings is computed every poll (not just at GAME_FINISHED) so the
  // in-progress live leaderboard (top 4) can render during
  // QUESTION_OPEN too -- finalStandings below stays the GAME_FINISHED-only
  // field the winner banner already relies on.
  const standings = await buildDevilsPlanStandings(admin, runId, participants ?? []);
  const finalStandings =
    state?.round_status === "GAME_FINISHED" ? standings : undefined;

  return NextResponse.json({
    status: run.status,
    isMyTurn: state?.holder_participant_id === participant.id,
    holderNickname: state?.holder_participant_id
      ? nicknameById.get(state.holder_participant_id) ?? null
      : null,
    roundStatus: state?.round_status ?? "OPEN",
    claimExpiresAt: state?.claim_expires_at ?? null,
    timeLimitSeconds: settings.time_limit_seconds,
    currentRoundIndex,
    roundCount: settings.round_count,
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
