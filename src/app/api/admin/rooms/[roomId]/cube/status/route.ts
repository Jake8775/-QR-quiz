import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveExpiredAttempt } from "@/lib/cubeGame/resolveExpiredAttempt";
import { buildCubeStandings } from "@/lib/cubeGame/scoreboard";

const ONLINE_THRESHOLD_MS = 30_000;

// Presenter poll, 1s interval (matches devils-plan/status's cadence).
// correct_answer is withheld while the round is still live (OPEN/
// CLAIMED) but revealed once it's ROUND_FINISHED -- same rule the
// participant-facing state route applies, and the same override of
// the original "always hidden, even from the presenter" R4 intent for
// this one moment (R: 진행자가 참가자들이 답을 못찾고 헤매는 경우
// 강제종료하면 정답을 공개해줄 수 있어야 함).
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
    .from("cube_settings")
    .select("cube_size, round_count, time_limit_seconds, correct_points, wrong_points")
    .eq("run_id", runId)
    .maybeSingle();
  if (!settings) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  // cube_game_state/cube_attempts only grant the owner SELECT, so
  // resolveExpiredAttempt's writes must go through the admin client.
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

  const { data: round } = await supabase
    .from("cube_rounds")
    .select("mode, front_view, side_view, top_view")
    .eq("run_id", runId)
    .eq("round_index", currentRoundIndex)
    .maybeSingle();

  // Scoped to the current round only -- attemptHistory is a per-round
  // scratch log (R: 2라운드 이상일 때 이전 라운드 시도기록은 CLEAR), not a
  // cumulative one across the whole run.
  const { data: attempts } = await supabase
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

  const standings = await buildCubeStandings(admin, runId, participantPayload);
  const finalStandings = state?.round_status === "GAME_FINISHED" ? standings : undefined;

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
    settings: {
      cubeSize: settings.cube_size,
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
    mode: round?.mode ?? null,
    frontView: round?.front_view ?? null,
    sideView: round?.side_view ?? null,
    topView: round?.top_view ?? null,
    attemptHistory,
    standings,
    revealedAnswer,
    finalStandings,
  });
}
