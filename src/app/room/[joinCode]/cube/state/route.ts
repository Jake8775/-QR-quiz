import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveExpiredAttempt } from "@/lib/cubeGame/resolveExpiredAttempt";
import { buildCubeStandings } from "@/lib/cubeGame/scoreboard";

const PARTICIPANT_COOKIE = "qz_participant";

// Participant poll, 2.5s interval -- lives under /room/[joinCode]/cube
// for the same qz_participant cookie path-scope reason as every other
// participant-facing route. correct_answer is withheld while the round
// is still live (OPEN/CLAIMED), but revealed once it's ROUND_FINISHED
// -- same rule devils-plan already applies to its unsolved combos (R:
// 진행자가 참가자들이 답을 못찾고 헤매는 경우 강제종료하면 정답을
// 공개해줄 수 있어야 함 -- applied uniformly across every MATH_GAME
// sub-game, overriding the original "always hidden" R4 intent for this
// specific moment).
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
    .from("cube_settings")
    .select("round_count, time_limit_seconds")
    .eq("run_id", runId)
    .maybeSingle();
  if (!settings) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const state = await resolveExpiredAttempt(admin, runId);
  const currentRoundIndex = state?.current_round_index ?? 0;

  const { data: round } = await admin
    .from("cube_rounds")
    .select("mode, front_view, side_view, top_view")
    .eq("run_id", runId)
    .eq("round_index", currentRoundIndex)
    .maybeSingle();

  const { data: participants } = await admin
    .from("participants")
    .select("id, nickname")
    .eq("run_id", runId)
    .is("removed_at", null);
  const nicknameById = new Map((participants ?? []).map((p) => [p.id, p.nickname]));

  // Scoped to the current round only -- attemptHistory is a per-round
  // scratch log (R: 2라운드 이상일 때 이전 라운드 시도기록은 CLEAR), not a
  // cumulative one across the whole run.
  const { data: attempts } = await admin
    .from("cube_attempts")
    .select("round_index, participant_id, submitted_value, result, points_delta, submitted_at")
    .eq("run_id", runId)
    .eq("round_index", currentRoundIndex)
    .order("submitted_at", { ascending: true });

  const attemptHistory = (attempts ?? []).map((a) => ({
    roundIndex: a.round_index,
    nickname: nicknameById.get(a.participant_id) ?? "알수없음",
    submittedValue: a.submitted_value,
    result: a.result,
    pointsDelta: a.points_delta,
  }));

  let finalStandings: { nickname: string; totalPoints: number }[] | undefined;
  if (state?.round_status === "GAME_FINISHED") {
    finalStandings = await buildCubeStandings(admin, runId, participants ?? []);
  }

  let revealedAnswer: number | null = null;
  if (state?.round_status === "ROUND_FINISHED") {
    const { data: secret } = await admin
      .from("cube_round_secrets")
      .select("correct_answer")
      .eq("run_id", runId)
      .eq("round_index", currentRoundIndex)
      .maybeSingle();
    revealedAnswer = secret?.correct_answer ?? null;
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
    mode: round?.mode ?? null,
    frontView: round?.front_view ?? null,
    sideView: round?.side_view ?? null,
    topView: round?.top_view ?? null,
    attemptHistory,
    revealedAnswer,
    finalStandings,
  });
}
