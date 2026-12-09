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
// LOBBY-display-only filter (see run-status/route.ts's identical
// constant for the full rationale) -- a closed-tab participant simply
// disappears from the lobby grid, never from the DB row, and reappears
// on the very next poll if they reconnect.
const LOBBY_STALE_HIDE_MS = 120_000;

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
    .from("math_tower_settings")
    .select("round_count, time_limit_seconds, correct_points, wrong_points")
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
    // Kicked participants must never resurface anywhere -- lobby list,
    // standings, "현재 1등" progress.
    .is("removed_at", null)
    .order("joined_at", { ascending: true });

  const now = Date.now();
  const participantPayload = (participants ?? []).map((p) => ({
    id: p.id,
    nickname: p.nickname,
    online: now - new Date(p.last_seen_at).getTime() < ONLINE_THRESHOLD_MS,
  }));
  const nicknameById = new Map(participantPayload.map((p) => [p.id, p.nickname]));
  // LOBBY-only display filter -- attemptHistory/standings/topProgress
  // below all resolve nicknames from the FULL nicknameById, only the
  // lobby grid response itself hides a stale-but-not-removed participant.
  const lobbyParticipantPayload = (participants ?? [])
    .filter((p) => now - new Date(p.last_seen_at).getTime() < LOBBY_STALE_HIDE_MS)
    .map((p) => ({
      id: p.id,
      nickname: p.nickname,
      online: now - new Date(p.last_seen_at).getTime() < ONLINE_THRESHOLD_MS,
    }));

  const currentRoundIndex = state?.current_round_index ?? 0;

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
  const roundOver = state?.round_status === "ROUND_FINISHED";

  // Fetched here (not just down at topProgress below) so it's available
  // for reuse by the "현재 1등" calc further down.
  const progressRows = await fetchRoundProgressRows(admin, runId, currentRoundIndex);

  // Unlike cube/devils-plan (where a combo, once shown, is already
  // CONSUMED and therefore safe to reveal early), math-tower's combos
  // are never consumed -- a participant/team can independently solve
  // the same combo any number of times (R: 참가자/팀별 독립 진행). So
  // showing any combo, or any attempt's actual expression, to the
  // shared presenter screen (which participants watch too) before the
  // round ends would let everyone just copy it for free points (R:
  // 진행자 화면에서 라운드마다 전체 정답 조합이나 시도기록이 보이면 안된다
  // -- 라운드가 종료되면 전체 정답을 보여주는거다). This is unconditional
  // -- there is no presenter toggle for it, unlike the other 3 brain
  // games. totalAnswerCount above stays unconditionally visible either
  // way (R: 정답 후보 개수는 항상 공개).
  //
  // No solved/unsolved split here -- unlike devils-plan, "맞춘 것"이
  // 참가자/팀마다 다르므로 이 공유 화면에서는 모든 정답을 동일하게 보여준다
  // (R: 참가자마다 맞추고 못맞춘게 다르니까 그냥 정답은 전부 파란색으로
  // 진행자화면에서 보여줘). Per-viewer solved status lives on the
  // participant route's allCombos[].solved instead.
  const allCombos = roundOver
    ? (roundAnswers ?? []).map((a) => ({
        displayExpression: a.display_expression,
        blockIndexOptions: a.block_index_options,
      }))
    : [];

  // attemptHistory itself (not just its expressions) is withheld pre-
  // reveal for the same reason -- even "누가 맞았는지" without the
  // expression would tell everyone which blocks to try next. Once the
  // round ends, the full history is safe (every combo is revealed
  // anyway at that point). The query itself is skipped (not just its
  // result discarded) while the round is open -- no reason to pull
  // attempt rows the response will never use.
  let attemptHistory: {
    roundIndex: number;
    nickname: string;
    displayExpression: string;
    result: "CORRECT" | "WRONG";
    pointsDelta: number;
  }[] = [];
  if (roundOver) {
    const { data: attempts } = await supabase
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
  // Reuses progressRows fetched above.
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
    },
    participants: run.status === "LOBBY" ? lobbyParticipantPayload : participantPayload,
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
