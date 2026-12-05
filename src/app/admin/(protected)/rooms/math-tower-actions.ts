"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { generateValidRound, type GeneratedRound } from "@/lib/mathTowerGame/generateRound";
import {
  mathTowerSetupSchema,
  type MathTowerSetupInput,
} from "@/lib/validation/mathTowerGame";
import { createConfirmedGroups } from "@/lib/groupMode/createConfirmedGroups";
import { createRoomAndRun, type ActionResult } from "./room-creation";

// "새로고침" button in the round wizard -- a pure computation with no DB
// writes, same as generateDevilsPlanRoundAction, but takes layerCount
// (R: 진행자가 목표층수를 먼저 입력한 상태에서 새로고침) since math-tower's
// layer count is presenter-chosen, not fixed. Clamped to [2,5]
// server-side regardless of what the client sent -- this is the
// app-level ceiling (R: 최대층수는 5층까지면 충분, 기존 생성 로직/DB의
// 7층 한도보다 낮춤), separate from generateValidRound's own benchmark-
// confirmed 7-layer ceiling (see docs/brain-game-rules.md), which stays
// unchanged so already-created 6/7-layer rounds keep working.
export async function generateMathTowerRoundAction(
  layerCount: number,
): Promise<{ success: true; round: GeneratedRound } | { success: false; error: string }> {
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) {
    return { success: false, error: "로그인이 필요합니다" };
  }

  const clampedLayerCount = Math.max(2, Math.min(5, Math.round(layerCount)));

  try {
    const round = generateValidRound(clampedLayerCount);
    return { success: true, round };
  } catch {
    return { success: false, error: "문제 생성에 실패했습니다. 다시 시도해주세요" };
  }
}

// Final commit: same shape as createDevilsPlanRoomAction (quiz+room+run
// created together with the mode's settings and seed content, assembled
// client-side through the round wizard), with math_tower_* tables
// instead of devils_plan_*.
export async function createMathTowerRoomAction(
  input: MathTowerSetupInput,
): Promise<ActionResult<{ roomId: string }>> {
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) {
    return { success: false, error: "로그인이 필요합니다" };
  }

  const parsed = mathTowerSetupSchema.safeParse(input);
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
      math_subgame: "MATH_TOWER",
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

  // answer_visible_to_presenter is left at its DB default (true) and
  // simply unused now -- unlike cube/devils-plan, math-tower's status
  // route never shows any combo before ROUND_FINISHED regardless of
  // this column's value (see status/route.ts's comment).
  const { error: settingsError } = await supabase.from("math_tower_settings").insert({
    run_id: run.id,
    round_count: roundCount,
    time_limit_seconds: timeLimitSeconds,
    correct_points: correctPoints,
    wrong_points: -wrongPoints,
  });
  if (settingsError) {
    return { success: false, error: "수식의탑 설정 저장에 실패했습니다" };
  }

  // math_tower_round_answers has zero RLS policies for any role -- the
  // owning presenter's own session can't write it either, so this must
  // go through the admin client (ownership was already proven by the
  // RLS-gated quiz/room/run inserts above). math_tower_rounds (the
  // public blocks/target) is written through the same admin client for
  // simplicity, matching devils-plan's pattern.
  const admin = createAdminClient();

  for (let roundIndex = 0; roundIndex < rounds.length; roundIndex++) {
    const round = rounds[roundIndex];

    const { error: roundError } = await admin.from("math_tower_rounds").insert({
      run_id: run.id,
      round_index: roundIndex,
      layer_count: round.layerCount,
      blocks: round.blocks,
      target_number: round.targetNumber,
    });
    if (roundError) {
      return { success: false, error: "라운드 저장에 실패했습니다" };
    }

    const { error: answersError } = await admin.from("math_tower_round_answers").insert(
      round.answerCombinations.map((combo) => ({
        run_id: run.id,
        round_index: roundIndex,
        display_expression: combo.displayExpression,
        block_index_options: combo.blockIndexOptions,
      })),
    );
    if (answersError) {
      return { success: false, error: "정답 조합 저장에 실패했습니다" };
    }
  }

  // round_opened_at is set to "now" here as a placeholder -- it gets
  // re-stamped to the real game-start time by startMathTowerRun once
  // the presenter actually starts the game, so a room that sits in the
  // lobby a long time doesn't open round 1 with an already-expired
  // deadline (same rationale documented in startRun.ts).
  const { error: stateError } = await admin.from("math_tower_game_state").insert({
    run_id: run.id,
    current_round_index: 0,
    round_status: "OPEN",
  });
  if (stateError) {
    return { success: false, error: "게임 상태 생성에 실패했습니다" };
  }

  // Team mode: teams are created CONFIRMED up front, same posture as
  // the other 3 brain games' team modes -- only scoring differs here
  // (team-direct-sum via teamTotals.ts, not an averaged
  // teamScoreboard.ts).
  if (teamMode && groupCount !== undefined) {
    const groupsResult = await createConfirmedGroups(admin, run.id, groupCount, joinCode);
    if (groupsResult.error) {
      return { success: false, error: groupsResult.error };
    }
  }

  revalidatePath("/admin");
  return { success: true, roomId: room.id };
}
