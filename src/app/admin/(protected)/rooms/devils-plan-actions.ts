"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { generateValidRound, type GeneratedRound } from "@/lib/devilsPlan/generateRound";
import {
  devilsPlanSetupSchema,
  type DevilsPlanSetupInput,
} from "@/lib/validation/devilsPlan";
import { createConfirmedGroups } from "@/lib/groupMode/createConfirmedGroups";
import { createRoomAndRun, type ActionResult } from "./room-creation";

// "새로고침" button in the round wizard -- a pure computation with no
// DB writes at all. The presenter can call this as many times as they
// like per round; only the final "이 라운드 확정" click moves a result
// into client-held draft state, and only the final "방 생성" click
// (createDevilsPlanRoomAction below) ever persists anything.
export async function generateDevilsPlanRoundAction(): Promise<
  { success: true; round: GeneratedRound } | { success: false; error: string }
> {
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) {
    return { success: false, error: "로그인이 필요합니다" };
  }

  try {
    const round = generateValidRound();
    return { success: true, round };
  } catch {
    return { success: false, error: "문제 생성에 실패했습니다. 다시 시도해주세요" };
  }
}

// Final commit: like createBaseballRoomAction, the quiz+room+run are
// created together with the mode's own settings and seed content, but
// here the content (rounds + their answer combinations) was already
// fully assembled client-side through the round wizard rather than
// entered as flat strings.
export async function createDevilsPlanRoomAction(
  input: DevilsPlanSetupInput,
): Promise<ActionResult<{ roomId: string }>> {
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) {
    return { success: false, error: "로그인이 필요합니다" };
  }

  const parsed = devilsPlanSetupSchema.safeParse(input);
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
      math_subgame: "DEVILS_PLAN",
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

  const { error: settingsError } = await supabase.from("devils_plan_settings").insert({
    run_id: run.id,
    round_count: roundCount,
    time_limit_seconds: timeLimitSeconds,
    correct_points: correctPoints,
    wrong_points: -wrongPoints,
    answer_visible_to_presenter: answerVisibleToPresenter,
  });
  if (settingsError) {
    return { success: false, error: "데블스플랜 설정 저장에 실패했습니다" };
  }

  // devils_plan_round_answers has zero RLS policies for any role -- the
  // owning presenter's own session can't write it either, so this must
  // go through the admin client (ownership was already proven by the
  // RLS-gated quiz/room/run inserts above). devils_plan_rounds (the
  // public terms/target) is written through the same admin client for
  // simplicity, even though it has an owner_select policy -- there's no
  // owner-insert policy on it, matching group_mode_settings-adjacent
  // tables' pattern of presenter-owned-but-admin-written content.
  const admin = createAdminClient();

  for (let roundIndex = 0; roundIndex < rounds.length; roundIndex++) {
    const round = rounds[roundIndex];

    const { error: roundError } = await admin.from("devils_plan_rounds").insert({
      run_id: run.id,
      round_index: roundIndex,
      terms: round.terms,
      target_number: round.targetNumber,
    });
    if (roundError) {
      return { success: false, error: "라운드 저장에 실패했습니다" };
    }

    const { error: answersError } = await admin.from("devils_plan_round_answers").insert(
      round.answerCombinations.map((combo) => ({
        run_id: run.id,
        round_index: roundIndex,
        display_expression: combo.displayExpression,
        cell_index_options: combo.cellIndexOptions,
      })),
    );
    if (answersError) {
      return { success: false, error: "정답 조합 저장에 실패했습니다" };
    }
  }

  const { error: stateError } = await admin.from("devils_plan_game_state").insert({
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
