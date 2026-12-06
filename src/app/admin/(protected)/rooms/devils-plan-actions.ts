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
// entered as flat strings. teamMode/groupCount now come from
// RoomCreateModal at "방 만들기" time rather than being fixed forever
// (R: 방을 만들 때마다 개인전/팀전을 다시 선택할 수 있게), so round
// content AND settings get written twice -- once into the live
// run_id-keyed tables (unchanged), once into quiz_id-keyed
// *_templates tables for reuseDevilsPlanRoomAction below.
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
    return { success: false, error: "두뇌게임 퀴즈 생성에 실패했습니다" };
  }

  const created = await createRoomAndRun(supabase, { ownerId: user.id, quizId: quiz.id, teamMode });
  if ("error" in created) {
    return { success: false, error: created.error };
  }
  const { room, run, joinCode } = created;

  // answer_visible_to_presenter is left at its DB default (true) and no
  // longer meaningfully read anywhere -- the live in-game dashboard now
  // unconditionally hides unsolved combos until ROUND_FINISHED (R: 라운드
  // 진행 중엔 항상 숨김), matching math-tower's posture. The "진행자 화면에
  // 정답 표시" checkbox with this same label now lives purely in
  // DevilsPlanRoomSetupForm's own client state, controlling only its
  // "새로고침" preview -- nothing to persist for that.
  const { error: settingsError } = await supabase.from("devils_plan_settings").insert({
    run_id: run.id,
    round_count: roundCount,
    time_limit_seconds: timeLimitSeconds,
    correct_points: correctPoints,
    wrong_points: -wrongPoints,
  });
  if (settingsError) {
    return { success: false, error: "수식완성 설정 저장에 실패했습니다" };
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

  // Batched into 2 multi-row inserts instead of looping 2 awaited
  // inserts per round -- on Vercel's free (Hobby) plan, a serverless
  // function response is capped at 10s, and a round-count loop of N
  // sequential round-trips to Supabase can blow past that under any
  // network hiccup, surfacing to the presenter as a browser-level "이
  // 페이지가 로드되지 않았습니다" error (the function got killed mid-
  // response, not a normal error the client code could catch). Fixed
  // across all 4 brain games' create/reuse actions.
  const { error: roundsError } = await admin.from("devils_plan_rounds").insert(
    rounds.map((round, roundIndex) => ({
      run_id: run.id,
      round_index: roundIndex,
      terms: round.terms,
      target_number: round.targetNumber,
    })),
  );
  if (roundsError) {
    return { success: false, error: "라운드 저장에 실패했습니다" };
  }

  const { error: answersError } = await admin.from("devils_plan_round_answers").insert(
    rounds.flatMap((round, roundIndex) =>
      round.answerCombinations.map((combo) => ({
        run_id: run.id,
        round_index: roundIndex,
        display_expression: combo.displayExpression,
        cell_index_options: combo.cellIndexOptions,
      })),
    ),
  );
  if (answersError) {
    return { success: false, error: "정답 조합 저장에 실패했습니다" };
  }

  const { error: stateError } = await admin.from("devils_plan_game_state").insert({
    run_id: run.id,
    current_round_index: 0,
    round_status: "OPEN",
  });
  if (stateError) {
    return { success: false, error: "게임 상태 생성에 실패했습니다" };
  }

  // Templates for reuse -- see reuseDevilsPlanRoomAction. No
  // consumed_at/consumed_by_participant_id to carry -- that's per-run
  // progress state, not content.
  const { error: templateSettingsError } = await admin
    .from("devils_plan_settings_templates")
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
  const { error: templateRoundsError } = await admin.from("devils_plan_round_templates").insert(
    rounds.map((round, roundIndex) => ({
      quiz_id: quiz.id,
      round_index: roundIndex,
      terms: round.terms,
      target_number: round.targetNumber,
    })),
  );
  if (templateRoundsError) {
    return { success: false, error: "재사용 템플릿 저장에 실패했습니다" };
  }
  const { error: templateAnswersError } = await admin.from("devils_plan_round_answer_templates").insert(
    rounds.flatMap((round, roundIndex) =>
      round.answerCombinations.map((combo) => ({
        quiz_id: quiz.id,
        round_index: roundIndex,
        display_expression: combo.displayExpression,
        cell_index_options: combo.cellIndexOptions,
      })),
    ),
  );
  if (templateAnswersError) {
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

// "방 만들기" on an EXISTING devils-plan (수식완성) quiz -- reads back
// the templates written by createDevilsPlanRoomAction above and copies
// them into a fresh run_id-keyed set of rows (each run gets its own
// independent consumed_at/consumed_by_participant_id progress, same as
// today), under whatever teamMode the presenter picks this time in
// RoomCreateModal.
export async function reuseDevilsPlanRoomAction(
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
    .from("devils_plan_settings_templates")
    .select("round_count, time_limit_seconds, correct_points, wrong_points")
    .eq("quiz_id", quizId)
    .maybeSingle();
  const { data: roundTemplates } = await admin
    .from("devils_plan_round_templates")
    .select("round_index, terms, target_number")
    .eq("quiz_id", quizId)
    .order("round_index", { ascending: true });
  const { data: answerTemplates } = await admin
    .from("devils_plan_round_answer_templates")
    .select("round_index, display_expression, cell_index_options")
    .eq("quiz_id", quizId);
  if (!settingsTemplate || !roundTemplates || roundTemplates.length === 0 || !answerTemplates) {
    return { success: false, error: "재사용할 콘텐츠를 찾을 수 없습니다" };
  }

  const created = await createRoomAndRun(supabase, { ownerId: user.id, quizId, teamMode });
  if ("error" in created) {
    return { success: false, error: created.error };
  }
  const { room, run, joinCode } = created;

  const { error: settingsError } = await supabase.from("devils_plan_settings").insert({
    run_id: run.id,
    round_count: settingsTemplate.round_count,
    time_limit_seconds: settingsTemplate.time_limit_seconds,
    correct_points: settingsTemplate.correct_points,
    wrong_points: settingsTemplate.wrong_points,
  });
  if (settingsError) {
    return { success: false, error: "수식완성 설정 저장에 실패했습니다" };
  }

  const { error: roundsError } = await admin.from("devils_plan_rounds").insert(
    roundTemplates.map((round) => ({
      run_id: run.id,
      round_index: round.round_index,
      terms: round.terms,
      target_number: round.target_number,
    })),
  );
  if (roundsError) {
    return { success: false, error: "라운드 저장에 실패했습니다" };
  }
  const { error: answersError } = await admin.from("devils_plan_round_answers").insert(
    answerTemplates.map((answer) => ({
      run_id: run.id,
      round_index: answer.round_index,
      display_expression: answer.display_expression,
      cell_index_options: answer.cell_index_options,
    })),
  );
  if (answersError) {
    return { success: false, error: "정답 조합 저장에 실패했습니다" };
  }

  const { error: stateError } = await admin.from("devils_plan_game_state").insert({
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
