import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveExpiredRound } from "@/lib/mathTowerGame/resolveExpiredRound";
import { buildMathTowerStandings } from "@/lib/mathTowerGame/scoreboard";
import { buildMathTowerTeamTotals } from "@/lib/mathTowerGame/teamTotals";
import {
  fetchRoundProgressRows,
  topIndividualProgress,
  topTeamProgress,
} from "@/lib/mathTowerGame/progress";

const ONLINE_THRESHOLD_MS = 30_000;

// Presenter poll, 1s interval (matches baseball/devils-plan status's
// cadence). RLS (owner_all on rooms, owner_select on quiz_runs/
// math_tower_* via the rooms join) already scopes every query below to
// this user's own rooms.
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
    .select("id, active_run_id, quizzes(math_game_team_mode)")
    .eq("id", roomId)
    .maybeSingle();
  if (!room || !room.active_run_id) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  const runId = room.active_run_id;
  const quiz = Array.isArray(room.quizzes) ? room.quizzes[0] : room.quizzes;
  const isTeamMode = quiz?.math_game_team_mode === true;

  const { data: run } = await supabase
    .from("quiz_runs")
    .select("id, status")
    .eq("id", runId)
    .maybeSingle();
  if (!run) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const { data: settings } = await supabase
    .from("math_tower_settings")
    .select(
      "round_count, time_limit_seconds, correct_points, wrong_points, answer_visible_to_presenter",
    )
    .eq("run_id", runId)
    .maybeSingle();
  if (!settings) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  // math_tower_game_state/math_tower_round_answers/math_tower_attempts
  // only grant the owner SELECT (round_answers grants nothing at all --
  // zero RLS), so resolveExpiredRound's writes and the round-answer
  // reads below must go through the admin client.
  const admin = createAdminClient();
  const state = await resolveExpiredRound(admin, runId);

  const { data: participants } = await supabase
    .from("participants")
    .select("id, nickname, group_id, last_seen_at")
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
    .from("math_tower_rounds")
    .select("blocks, layer_count, target_number")
    .eq("run_id", runId)
    .eq("round_index", currentRoundIndex)
    .maybeSingle();

  const { data: roundAnswers } = await admin
    .from("math_tower_round_answers")
    .select("display_expression")
    .eq("run_id", runId)
    .eq("round_index", currentRoundIndex);

  const totalAnswerCount = roundAnswers?.length ?? 0;

  // Shown throughout the round when the presenter opted into
  // answer_visible_to_presenter at room creation -- here this toggle
  // means "전체 정답조합을 라운드 중에도 미리 볼지" (same condition shape
  // as devils-plan's unsolvedCombos toggle, but math-tower reveals ALL
  // combos, not just unsolved ones -- there's no "consumed" concept
  // here). totalAnswerCount above stays unconditionally visible either
  // way (R: 후보정답이 몇개인지는 알려줘야한다).
  const allCombos =
    settings.answer_visible_to_presenter || state?.round_status === "ROUND_FINISHED"
      ? (roundAnswers ?? []).map((a) => ({ displayExpression: a.display_expression }))
      : [];

  const { data: attempts } = await supabase
    .from("math_tower_attempts")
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

  const standings = isTeamMode ? [] : await buildMathTowerStandings(admin, runId, participantPayload);
  const teamTotalsResult = isTeamMode ? await buildMathTowerTeamTotals(admin, runId) : [];
  const finalStandings = state?.round_status === "GAME_FINISHED" ? standings : undefined;
  const finalTeamTotals =
    state?.round_status === "GAME_FINISHED" && teamTotalsResult.length > 0
      ? teamTotalsResult
      : undefined;

  // "현재 1등" -- round-scoped, resets on round change (R: 해당 라운드
  // 기준으로 현재 1등인거다). Individual mode: participant nicknames.
  // Team mode: team names (groups.name) instead (R: 현재 1등 팀: {조이름}).
  const progressRows = await fetchRoundProgressRows(admin, runId, currentRoundIndex);
  let topProgress: { solvedCount: number; nicknames: string[] };
  if (isTeamMode) {
    const { data: groups } = await admin.from("groups").select("id, name").eq("run_id", runId);
    const teamNameById = new Map((groups ?? []).map((g) => [g.id, g.name]));
    const top = topTeamProgress(progressRows, teamNameById);
    topProgress = { solvedCount: top.solvedCount, nicknames: top.names };
  } else {
    const top = topIndividualProgress(progressRows, nicknameById);
    topProgress = { solvedCount: top.solvedCount, nicknames: top.names };
  }

  return NextResponse.json({
    status: run.status,
    isTeamMode,
    settings: {
      roundCount: settings.round_count,
      timeLimitSeconds: settings.time_limit_seconds,
      correctPoints: settings.correct_points,
      wrongPoints: settings.wrong_points,
      answerVisibleToPresenter: settings.answer_visible_to_presenter,
    },
    participants: participantPayload,
    currentRoundIndex,
    roundStatus: state?.round_status ?? "OPEN",
    roundOpenedAt: state?.round_opened_at ?? null,
    blocks: round?.blocks ?? null,
    layerCount: round?.layer_count ?? null,
    targetNumber: round?.target_number ?? null,
    totalAnswerCount,
    topProgress,
    allCombos,
    attemptHistory,
    standings: isTeamMode ? undefined : standings,
    teamTotals: isTeamMode ? teamTotalsResult : undefined,
    finalStandings,
    finalTeamTotals,
  });
}
