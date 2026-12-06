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
// instead of devils_plan_*. teamMode/groupCount now come from
// RoomCreateModal at "방 만들기" time rather than being fixed forever
// (R: 방을 만들 때마다 개인전/팀전을 다시 선택할 수 있게), so round
// content AND settings get written twice -- once into the live
// run_id-keyed tables (unchanged), once into quiz_id-keyed
// *_templates tables for reuseMathTowerRoomAction below.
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

  const created = await createRoomAndRun(supabase, { ownerId: user.id, quizId: quiz.id, teamMode });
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

  // Batched into 2 multi-row inserts instead of looping 2 awaited
  // inserts per round -- on Vercel's free (Hobby) plan, a serverless
  // function response is capped at 10s, and a round-count loop of N
  // sequential round-trips to Supabase can blow past that under any
  // network hiccup, surfacing to the presenter as a browser-level "이
  // 페이지가 로드되지 않았습니다" error (the function got killed mid-
  // response, not a normal error the client code could catch). Fixed
  // across all 4 brain games' create/reuse actions.
  const { error: roundsError } = await admin.from("math_tower_rounds").insert(
    rounds.map((round, roundIndex) => ({
      run_id: run.id,
      round_index: roundIndex,
      layer_count: round.layerCount,
      blocks: round.blocks,
      target_number: round.targetNumber,
    })),
  );
  if (roundsError) {
    return { success: false, error: "라운드 저장에 실패했습니다" };
  }

  const { error: answersError } = await admin.from("math_tower_round_answers").insert(
    rounds.flatMap((round, roundIndex) =>
      round.answerCombinations.map((combo) => ({
        run_id: run.id,
        round_index: roundIndex,
        display_expression: combo.displayExpression,
        block_index_options: combo.blockIndexOptions,
      })),
    ),
  );
  if (answersError) {
    return { success: false, error: "정답 조합 저장에 실패했습니다" };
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

  // Templates for reuse -- see reuseMathTowerRoomAction. No progress
  // columns to carry (math_tower_answer_progress is per-run already).
  const { error: templateSettingsError } = await admin
    .from("math_tower_settings_templates")
    .insert({
      quiz_id: quiz.id,
      round_count: roundCount,
      time_limit_seconds: timeLimitSeconds,
      correct_points: correctPoints,
      wrong_points: -wrongPoints,
    });
  if (templateSettingsError) {
    return { success: false, error: "재사용 템플릿 저장에 실패했습니다" };
  }
  const { error: templateRoundsError } = await admin.from("math_tower_round_templates").insert(
    rounds.map((round, roundIndex) => ({
      quiz_id: quiz.id,
      round_index: roundIndex,
      layer_count: round.layerCount,
      blocks: round.blocks,
      target_number: round.targetNumber,
    })),
  );
  if (templateRoundsError) {
    return { success: false, error: "재사용 템플릿 저장에 실패했습니다" };
  }
  const { error: templateAnswersError } = await admin.from("math_tower_round_answer_templates").insert(
    rounds.flatMap((round, roundIndex) =>
      round.answerCombinations.map((combo) => ({
        quiz_id: quiz.id,
        round_index: roundIndex,
        display_expression: combo.displayExpression,
        block_index_options: combo.blockIndexOptions,
      })),
    ),
  );
  if (templateAnswersError) {
    return { success: false, error: "재사용 템플릿 저장에 실패했습니다" };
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

// "방 만들기" on an EXISTING math-tower (수식의탑) quiz -- reads back the
// templates written by createMathTowerRoomAction above and copies them
// into a fresh run_id-keyed set of rows, under whatever teamMode the
// presenter picks this time in RoomCreateModal.
export async function reuseMathTowerRoomAction(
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
    .from("math_tower_settings_templates")
    .select("round_count, time_limit_seconds, correct_points, wrong_points")
    .eq("quiz_id", quizId)
    .maybeSingle();
  const { data: roundTemplates } = await admin
    .from("math_tower_round_templates")
    .select("round_index, layer_count, blocks, target_number")
    .eq("quiz_id", quizId)
    .order("round_index", { ascending: true });
  const { data: answerTemplates } = await admin
    .from("math_tower_round_answer_templates")
    .select("round_index, display_expression, block_index_options")
    .eq("quiz_id", quizId);
  if (!settingsTemplate || !roundTemplates || roundTemplates.length === 0 || !answerTemplates) {
    return { success: false, error: "재사용할 콘텐츠를 찾을 수 없습니다" };
  }

  const created = await createRoomAndRun(supabase, { ownerId: user.id, quizId, teamMode });
  if ("error" in created) {
    return { success: false, error: created.error };
  }
  const { room, run, joinCode } = created;

  const { error: settingsError } = await supabase.from("math_tower_settings").insert({
    run_id: run.id,
    round_count: settingsTemplate.round_count,
    time_limit_seconds: settingsTemplate.time_limit_seconds,
    correct_points: settingsTemplate.correct_points,
    wrong_points: settingsTemplate.wrong_points,
  });
  if (settingsError) {
    return { success: false, error: "수식의탑 설정 저장에 실패했습니다" };
  }

  const { error: roundsError } = await admin.from("math_tower_rounds").insert(
    roundTemplates.map((round) => ({
      run_id: run.id,
      round_index: round.round_index,
      layer_count: round.layer_count,
      blocks: round.blocks,
      target_number: round.target_number,
    })),
  );
  if (roundsError) {
    return { success: false, error: "라운드 저장에 실패했습니다" };
  }
  const { error: answersError } = await admin.from("math_tower_round_answers").insert(
    answerTemplates.map((answer) => ({
      run_id: run.id,
      round_index: answer.round_index,
      display_expression: answer.display_expression,
      block_index_options: answer.block_index_options,
    })),
  );
  if (answersError) {
    return { success: false, error: "정답 조합 저장에 실패했습니다" };
  }

  const { error: stateError } = await admin.from("math_tower_game_state").insert({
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
