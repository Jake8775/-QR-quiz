"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  generateValidRound,
  recomputeAnswerForMode,
  type CubeGeneratedRound,
  type CubeMode,
} from "@/lib/cubeGame/generateRound";
import { cubeSetupSchema, type CubeSetupInput } from "@/lib/validation/cubeGame";
import { createConfirmedGroups } from "@/lib/groupMode/createConfirmedGroups";
import { createRoomAndRun, type ActionResult } from "./room-creation";

// "새로고침" button in the round wizard -- a pure computation with no
// DB writes at all, same role as generateDevilsPlanRoundAction. The
// result (including correctAnswer) is held only in client state until
// confirmed -- the wizard UI itself never renders correctAnswer (R4).
export async function generateCubeRoundAction(
  cubeSize: number,
  mode: CubeMode,
): Promise<{ success: true; round: CubeGeneratedRound } | { success: false; error: string }> {
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) {
    return { success: false, error: "로그인이 필요합니다" };
  }
  if (!Number.isInteger(cubeSize) || cubeSize < 2 || cubeSize > 5) {
    return { success: false, error: "큐브 크기가 올바르지 않습니다" };
  }
  if (mode !== "MAX" && mode !== "MIN") {
    return { success: false, error: "모드가 올바르지 않습니다" };
  }

  try {
    const round = generateValidRound(cubeSize, mode);
    return { success: true, round };
  } catch {
    return { success: false, error: "문제 생성에 실패했습니다. 다시 시도해주세요" };
  }
}

// Mode-only toggle on an already-generated round (R: 최대/최소 체크박스를
// 바꾸면 큐브는 그대로고 정답만 바뀌어야 함) -- re-derives correctAnswer
// for the SAME frontView/sideView/topView rather than re-rolling a new
// cube via generateCubeRoundAction. Pure computation, no DB writes.
export async function recomputeCubeAnswerAction(
  frontView: number[][],
  sideView: number[][],
  topView: number[][],
  cubeSize: number,
  mode: CubeMode,
): Promise<{ success: true; correctAnswer: number } | { success: false; error: string }> {
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) {
    return { success: false, error: "로그인이 필요합니다" };
  }
  if (!Number.isInteger(cubeSize) || cubeSize < 2 || cubeSize > 5) {
    return { success: false, error: "큐브 크기가 올바르지 않습니다" };
  }
  if (mode !== "MAX" && mode !== "MIN") {
    return { success: false, error: "모드가 올바르지 않습니다" };
  }

  const correctAnswer = recomputeAnswerForMode(frontView, sideView, topView, cubeSize, mode);
  return { success: true, correctAnswer };
}

// Final commit: quiz+room+run created together with the mode's own
// settings and seed content, same shape as createDevilsPlanRoomAction.
// correct_answer goes into cube_round_secrets (zero-RLS, service-role
// only) -- never into the public cube_rounds row. teamMode/groupCount
// now come from RoomCreateModal at "방 만들기" time rather than being
// fixed forever (R: 방을 만들 때마다 개인전/팀전을 다시 선택할 수 있게),
// so round content AND settings get written twice -- once into the
// live run_id-keyed tables (unchanged), once into quiz_id-keyed
// *_templates tables for reuseCubeRoomAction below.
export async function createCubeRoomAction(
  input: CubeSetupInput,
): Promise<ActionResult<{ roomId: string }>> {
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) {
    return { success: false, error: "로그인이 필요합니다" };
  }

  const parsed = cubeSetupSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "입력값이 올바르지 않습니다",
    };
  }
  const {
    topic,
    roundCount,
    timeLimitSeconds,
    correctPoints,
    wrongPoints,
    teamMode,
    groupCount,
    rounds,
  } = parsed.data;

  const { data: quiz, error: quizError } = await supabase
    .from("quizzes")
    .insert({
      owner_id: user.id,
      title: topic,
      mode: "MATH_GAME",
      math_subgame: "CUBE_SPATIAL",
      math_game_team_mode: teamMode,
    })
    .select("id")
    .single();
  if (quizError || !quiz) {
    return { success: false, error: "두뇌게임 퀴즈 생성에 실패했습니다" };
  }

  const created = await createRoomAndRun(supabase, { ownerId: user.id, quizId: quiz.id, teamMode });
  if ("error" in created) {
    return { success: false, error: created.error };
  }
  const { room, run, joinCode } = created;

  // answer_visible_to_presenter is left at its DB default (true) and no
  // longer meaningfully read anywhere -- the live in-game dashboard now
  // unconditionally hides the correct answer until ROUND_FINISHED (R:
  // 라운드 진행 중엔 항상 숨김), matching math-tower/devils-plan's posture.
  // The "진행자 화면에 정답 표시" checkbox with this same label now lives
  // purely in CubeRoomSetupForm's own client state, controlling only its
  // "새로고침" preview -- nothing to persist for that.
  const { error: settingsError } = await supabase.from("cube_settings").insert({
    run_id: run.id,
    round_count: roundCount,
    time_limit_seconds: timeLimitSeconds,
    correct_points: correctPoints,
    wrong_points: -wrongPoints,
  });
  if (settingsError) {
    return { success: false, error: "큐브게임 설정 저장에 실패했습니다" };
  }

  // cube_round_secrets has zero RLS policies for any role -- the owning
  // presenter's own session can't write it either, so this must go
  // through the admin client (ownership already proven by the
  // RLS-gated quiz/room/run inserts above). cube_rounds (the public
  // front/side/top views) is written through the same admin client for
  // simplicity, even though it has an owner_select policy -- there's no
  // owner-insert policy on it, matching devils_plan_rounds' precedent.
  const admin = createAdminClient();

  // Batched into 2 multi-row inserts instead of looping 2 awaited
  // inserts per round -- on Vercel's free (Hobby) plan, a serverless
  // function response is capped at 10s, and a round-count loop of N
  // sequential round-trips to Supabase can blow past that under any
  // network hiccup, surfacing to the presenter as a browser-level "이
  // 페이지가 로드되지 않았습니다" error (the function got killed mid-
  // response, not a normal error the client code could catch). Fixed
  // across all 4 brain games' create/reuse actions.
  const { error: roundsError } = await admin.from("cube_rounds").insert(
    rounds.map((round, roundIndex) => ({
      run_id: run.id,
      round_index: roundIndex,
      mode: round.mode,
      front_view: round.frontView,
      side_view: round.sideView,
      top_view: round.topView,
    })),
  );
  if (roundsError) {
    return { success: false, error: "라운드 저장에 실패했습니다" };
  }

  const { error: secretsError } = await admin.from("cube_round_secrets").insert(
    rounds.map((round, roundIndex) => ({
      run_id: run.id,
      round_index: roundIndex,
      correct_answer: round.correctAnswer,
    })),
  );
  if (secretsError) {
    return { success: false, error: "정답 저장에 실패했습니다" };
  }

  const { error: stateError } = await admin.from("cube_game_state").insert({
    run_id: run.id,
    current_round_index: 0,
    round_status: "OPEN",
  });
  if (stateError) {
    return { success: false, error: "게임 상태 생성에 실패했습니다" };
  }

  // Templates for reuse -- see reuseCubeRoomAction.
  const { error: templateSettingsError } = await admin.from("cube_settings_templates").insert({
    quiz_id: quiz.id,
    round_count: roundCount,
    time_limit_seconds: timeLimitSeconds,
    correct_points: correctPoints,
    wrong_points: -wrongPoints,
  });
  if (templateSettingsError) {
    return { success: false, error: "재사용 템플릿 저장에 실패했습니다" };
  }
  const { error: templateRoundsError } = await admin.from("cube_round_templates").insert(
    rounds.map((round, roundIndex) => ({
      quiz_id: quiz.id,
      round_index: roundIndex,
      mode: round.mode,
      front_view: round.frontView,
      side_view: round.sideView,
      top_view: round.topView,
    })),
  );
  if (templateRoundsError) {
    return { success: false, error: "재사용 템플릿 저장에 실패했습니다" };
  }
  const { error: templateSecretsError } = await admin.from("cube_round_secret_templates").insert(
    rounds.map((round, roundIndex) => ({
      quiz_id: quiz.id,
      round_index: roundIndex,
      correct_answer: round.correctAnswer,
    })),
  );
  if (templateSecretsError) {
    return { success: false, error: "재사용 템플릿 저장에 실패했습니다" };
  }

  // Team mode: teams are created CONFIRMED up front, same posture as
  // every other mode's team variant -- the claim/attempt mechanic
  // itself stays individual (any team member may claim); only final
  // scoring adds a team average alongside individual standings.
  if (teamMode && groupCount !== undefined) {
    const groupsResult = await createConfirmedGroups(admin, run.id, groupCount, joinCode);
    if (groupsResult.error) {
      return { success: false, error: groupsResult.error };
    }
  }

  revalidatePath("/admin");
  return { success: true, roomId: room.id };
}

// "방 만들기" on an EXISTING cube quiz -- reads back the templates
// written by createCubeRoomAction above and copies them into a fresh
// run_id-keyed set of rows, under whatever teamMode the presenter
// picks this time in RoomCreateModal.
export async function reuseCubeRoomAction(
  quizId: string,
  teamMode: boolean,
  groupCount?: number,
): Promise<ActionResult<{ roomId: string }>> {
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) {
    return { success: false, error: "로그인이 필요합니다" };
  }
  if (teamMode && (groupCount === undefined || groupCount < 2 || groupCount > 20)) {
    return { success: false, error: "조 개수는 2개 이상 20개 이하여야 합니다" };
  }

  const { data: quiz } = await supabase
    .from("quizzes")
    .select("id")
    .eq("id", quizId)
    .eq("owner_id", user.id)
    .maybeSingle();
  if (!quiz) {
    return { success: false, error: "퀴즈를 찾을 수 없습니다" };
  }

  const admin = createAdminClient();
  const { data: settingsTemplate } = await admin
    .from("cube_settings_templates")
    .select("round_count, time_limit_seconds, correct_points, wrong_points")
    .eq("quiz_id", quizId)
    .maybeSingle();
  const { data: roundTemplates } = await admin
    .from("cube_round_templates")
    .select("round_index, mode, front_view, side_view, top_view")
    .eq("quiz_id", quizId)
    .order("round_index", { ascending: true });
  const { data: secretTemplates } = await admin
    .from("cube_round_secret_templates")
    .select("round_index, correct_answer")
    .eq("quiz_id", quizId);
  if (!settingsTemplate || !roundTemplates || roundTemplates.length === 0 || !secretTemplates) {
    return { success: false, error: "재사용할 콘텐츠를 찾을 수 없습니다" };
  }
  const secretByRoundIndex = new Map(secretTemplates.map((s) => [s.round_index, s.correct_answer]));

  const created = await createRoomAndRun(supabase, { ownerId: user.id, quizId, teamMode });
  if ("error" in created) {
    return { success: false, error: created.error };
  }
  const { room, run, joinCode } = created;

  const { error: settingsError } = await supabase.from("cube_settings").insert({
    run_id: run.id,
    round_count: settingsTemplate.round_count,
    time_limit_seconds: settingsTemplate.time_limit_seconds,
    correct_points: settingsTemplate.correct_points,
    wrong_points: settingsTemplate.wrong_points,
  });
  if (settingsError) {
    return { success: false, error: "큐브게임 설정 저장에 실패했습니다" };
  }

  const { error: roundsError } = await admin.from("cube_rounds").insert(
    roundTemplates.map((round) => ({
      run_id: run.id,
      round_index: round.round_index,
      mode: round.mode,
      front_view: round.front_view,
      side_view: round.side_view,
      top_view: round.top_view,
    })),
  );
  if (roundsError) {
    return { success: false, error: "라운드 저장에 실패했습니다" };
  }
  const { error: secretsError } = await admin.from("cube_round_secrets").insert(
    roundTemplates.map((round) => ({
      run_id: run.id,
      round_index: round.round_index,
      correct_answer: secretByRoundIndex.get(round.round_index)!,
    })),
  );
  if (secretsError) {
    return { success: false, error: "정답 저장에 실패했습니다" };
  }

  const { error: stateError } = await admin.from("cube_game_state").insert({
    run_id: run.id,
    current_round_index: 0,
    round_status: "OPEN",
  });
  if (stateError) {
    return { success: false, error: "게임 상태 생성에 실패했습니다" };
  }

  if (teamMode && groupCount !== undefined) {
    const groupsResult = await createConfirmedGroups(admin, run.id, groupCount, joinCode);
    if (groupsResult.error) {
      return { success: false, error: groupsResult.error };
    }
  }

  revalidatePath("/admin");
  return { success: true, roomId: room.id };
}
