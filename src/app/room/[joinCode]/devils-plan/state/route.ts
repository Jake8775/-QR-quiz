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
    .select("id, nickname")
    .eq("participant_session_id", sessionId)
    .eq("run_id", runId)
    .maybeSingle();
  if (!participant) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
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
    .select("display_expression, cell_index_options, consumed_at")
    .eq("run_id", runId)
    .eq("round_index", currentRoundIndex);

  const totalAnswerCount = roundAnswers?.length ?? 0;
  const revealedCombos = (roundAnswers ?? [])
    .filter((a) => a.consumed_at)
    .map((a) => ({
      displayExpression: a.display_expression,
      cellIndexOptions: a.cell_index_options,
    }));
  const remainingAnswerCount = totalAnswerCount - revealedCombos.length;

  const { data: participants } = await admin
    .from("participants")
    .select("id, nickname")
    .eq("run_id", runId);
  const nicknameById = new Map((participants ?? []).map((p) => [p.id, p.nickname]));

  const { data: attempts } = await admin
    .from("devils_plan_attempts")
    .select("round_index, participant_id, display_expression, result, points_delta, submitted_at")
    .eq("run_id", runId)
    .order("submitted_at", { ascending: true });

  const attemptHistory = (attempts ?? []).map((a) => ({
    roundIndex: a.round_index,
    nickname: nicknameById.get(a.participant_id) ?? "알수없음",
    displayExpression: a.display_expression,
    result: a.result,
    pointsDelta: a.points_delta,
  }));

  let finalStandings: { participantId: string; nickname: string; totalPoints: number }[] | undefined;
  if (state?.round_status === "GAME_FINISHED") {
    finalStandings = await buildDevilsPlanStandings(admin, runId, participants ?? []);
  }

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
    attemptHistory,
    finalStandings,
  });
}
