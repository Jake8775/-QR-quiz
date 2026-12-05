"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { generateValidRound, type CubeGeneratedRound, type CubeMode } from "@/lib/cubeGame/generateRound";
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

// Final commit: quiz+room+run created together with the mode's own
// settings and seed content, same shape as createDevilsPlanRoomAction.
// correct_answer goes into cube_round_secrets (zero-RLS, service-role
// only) -- never into the public cube_rounds row.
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
    cubeSize,
    roundCount,
    timeLimitSeconds,
    correctPoints,
    wrongPoints,
    answerVisibleToPresenter,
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
    return { success: false, error: "수학게임 퀴즈 생성에 실패했습니다" };
  }

  const created = await createRoomAndRun(supabase, { ownerId: user.id, quizId: quiz.id });
  if ("error" in created) {
    return { success: false, error: created.error };
  }
  const { room, run, joinCode } = created;

  const { error: settingsError } = await supabase.from("cube_settings").insert({
    run_id: run.id,
    cube_size: cubeSize,
    round_count: roundCount,
    time_limit_seconds: timeLimitSeconds,
    correct_points: correctPoints,
    wrong_points: -wrongPoints,
    answer_visible_to_presenter: answerVisibleToPresenter,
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

  for (let roundIndex = 0; roundIndex < rounds.length; roundIndex++) {
    const round = rounds[roundIndex];

    const { error: roundError } = await admin.from("cube_rounds").insert({
      run_id: run.id,
      round_index: roundIndex,
      mode: round.mode,
      front_view: round.frontView,
      side_view: round.sideView,
      top_view: round.topView,
    });
    if (roundError) {
      return { success: false, error: "라운드 저장에 실패했습니다" };
    }

    const { error: secretError } = await admin.from("cube_round_secrets").insert({
      run_id: run.id,
      round_index: roundIndex,
      correct_answer: round.correctAnswer,
    });
    if (secretError) {
      return { success: false, error: "정답 저장에 실패했습니다" };
    }
  }

  const { error: stateError } = await admin.from("cube_game_state").insert({
    run_id: run.id,
    current_round_index: 0,
    round_status: "OPEN",
  });
  if (stateError) {
    return { success: false, error: "게임 상태 생성에 실패했습니다" };
  }

  // Team mode: teams are created CONFIRMED up front, same posture as
  // TEAM mode's createTeamRoomAction -- the claim/attempt mechanic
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
