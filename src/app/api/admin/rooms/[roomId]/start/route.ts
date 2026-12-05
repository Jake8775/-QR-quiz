import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { openQuestion } from "@/lib/runEngine/openQuestion";
import {
  startGroupModeRun,
  startSoloModeRun,
  snapshotGroupMembership,
} from "@/lib/groupMode/startRun";
import { startBaseballRun } from "@/lib/baseballGame/startRun";
import { startDevilsPlanRun } from "@/lib/devilsPlan/startRun";
import { startCubeRun } from "@/lib/cubeGame/startRun";
import { startMathTowerRun } from "@/lib/mathTowerGame/startRun";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ roomId: string }> },
) {
  const { roomId } = await params;
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  // RLS (owner_all on rooms/quiz_runs) scopes this to the caller's own
  // rooms, so a non-owner's request simply yields no rows.
  const { data: room } = await supabase
    .from("rooms")
    .select("id, active_run_id, quizzes(mode, math_subgame)")
    .eq("id", roomId)
    .maybeSingle();
  if (!room || !room.active_run_id) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const { data: run } = await supabase
    .from("quiz_runs")
    .select("id, status, state_version, team_mode")
    .eq("id", room.active_run_id)
    .maybeSingle();
  if (!run) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  if (run.status !== "LOBBY") {
    return NextResponse.json(
      { error: "퀴즈가 이미 시작되었습니다" },
      { status: 409 },
    );
  }

  const quiz = Array.isArray(room.quizzes) ? room.quizzes[0] : room.quizzes;

  // run_questions/run_question_states only grant the owner SELECT, so the
  // actual state transition must go through the service-role client --
  // ownership was already proven by the RLS reads above. Created early
  // (not just before the fallback branch) so the MATH_GAME branches
  // below can also use it for their team-mode membership snapshot.
  const admin = createAdminClient();
  // Driven by this room's own quiz_runs.team_mode now (R: 방을 만들
  // 때마다 개인전/팀전을 다시 선택할 수 있게) rather than
  // quizzes.math_game_team_mode, which only ever reflected the mode
  // this content was first created under.
  const isMathGameTeamMode = quiz?.mode === "MATH_GAME" && run.team_mode === true;

  if (quiz?.mode === "GROUP") {
    const result = await startGroupModeRun(supabase, run.id);
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ ok: true });
  }
  if (quiz?.mode === "SOLO") {
    const result = await startSoloModeRun(supabase, run.id);
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ ok: true });
  }
  if (quiz?.mode === "MATH_GAME" && quiz.math_subgame === "DEVILS_PLAN") {
    const result = await startDevilsPlanRun(supabase, run.id);
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    // Team mode: teams were already created CONFIRMED at room-creation
    // time (createDevilsPlanRoomAction) -- just snapshot membership so
    // buildCubeTeamScores-style averaging can run once the game ends.
    if (isMathGameTeamMode) {
      await snapshotGroupMembership(admin, run.id);
    }
    return NextResponse.json({ ok: true });
  }
  if (quiz?.mode === "MATH_GAME" && quiz.math_subgame === "CUBE_SPATIAL") {
    const result = await startCubeRun(supabase, run.id);
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    if (isMathGameTeamMode) {
      await snapshotGroupMembership(admin, run.id);
    }
    return NextResponse.json({ ok: true });
  }
  if (quiz?.mode === "MATH_GAME" && quiz.math_subgame === "MATH_TOWER") {
    const result = await startMathTowerRun(supabase, run.id);
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    // No snapshotGroupMembership call -- math-tower team scoring
    // (teamTotals.ts) aggregates math_tower_attempts.points_delta
    // directly by group_id, unlike the other 3 brain games'
    // member_snapshot-based averaging, so there's nothing to snapshot.
    return NextResponse.json({ ok: true });
  }
  if (quiz?.mode === "MATH_GAME") {
    const result = await startBaseballRun(supabase, run.id, isMathGameTeamMode);
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    if (isMathGameTeamMode) {
      await snapshotGroupMembership(admin, run.id);
    }
    return NextResponse.json({ ok: true });
  }

  const { data: firstQuestion } = await supabase
    .from("run_questions")
    .select("id, time_limit_seconds")
    .eq("run_id", run.id)
    .order("order_index", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (!firstQuestion) {
    return NextResponse.json(
      { error: "문제가 없는 퀴즈입니다" },
      { status: 409 },
    );
  }

  // Team mode: run_questions already exist (the presenter authored them
  // directly at room-creation time, same pipeline as a non-team room) --
  // no flattening needed, just a one-time membership snapshot so
  // buildGroupScores can compute each team's average once the run
  // finishes. A non-team room has no `groups` rows at all, so this is a
  // no-op there. Driven by quiz_runs.team_mode now, not quizzes.mode ===
  // 'TEAM' -- the same NORMAL/TEAM-authored quiz can become either kind
  // of room (R: 방을 만들 때마다 개인전/팀전을 다시 선택할 수 있게).
  if ((quiz?.mode === "NORMAL" || quiz?.mode === "TEAM") && run.team_mode) {
    await snapshotGroupMembership(admin, run.id);
  }

  const openError = await openQuestion(admin, {
    runId: run.id,
    runQuestionId: firstQuestion.id,
    timeLimitSeconds: firstQuestion.time_limit_seconds,
    currentQuestionIndex: 0,
    stateVersion: run.state_version,
  });
  if (openError) {
    return NextResponse.json({ error: openError.error }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
