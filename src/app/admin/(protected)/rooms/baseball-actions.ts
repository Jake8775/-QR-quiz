"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  baseballSetupSchema,
  randomBaseballAnswer,
  type BaseballSetupInput,
} from "@/lib/validation/baseball";
import { createConfirmedGroups } from "@/lib/groupMode/createConfirmedGroups";
import { createRoomAndRun, type ActionResult } from "./room-creation";

// MATH_GAME mode, baseball sub-game: like SOLO/GROUP, the quiz+room+run
// are created together with the mode's own settings, but unlike SOLO/
// GROUP there's no participant-authored content -- every round's answer
// is entered by the presenter up front (R6, confirmed with the user),
// so this action also seeds baseball_round_answers and the initial
// baseball_game_state row.
export async function createBaseballRoomAction(
  input: BaseballSetupInput,
): Promise<ActionResult<{ roomId: string }>> {
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) {
    return { success: false, error: "로그인이 필요합니다" };
  }

  const parsed = baseballSetupSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "입력값이 올바르지 않습니다",
    };
  }
  const { topic, digitCount, timeLimitSeconds, roundAnswers, teamMode, groupCount } =
    parsed.data;

  const { data: quiz, error: quizError } = await supabase
    .from("quizzes")
    .insert({
      owner_id: user.id,
      title: topic,
      mode: "MATH_GAME",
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

  const { error: settingsError } = await supabase.from("baseball_settings").insert({
    run_id: run.id,
    digit_count: digitCount,
    round_count: roundAnswers.length,
    time_limit_seconds: timeLimitSeconds,
  });
  if (settingsError) {
    return { success: false, error: "야구게임 설정 저장에 실패했습니다" };
  }

  // baseball_round_answers has zero RLS policies for any role -- the
  // owning presenter's own session can't write it either, so this must
  // go through the admin client (ownership was already proven by the
  // RLS-gated quiz/room/run inserts above). A "random" round's answer
  // is rolled right here, server-side, and immediately written to a
  // zero-RLS table -- it never passes back through any response, so
  // the presenter who chose "랜덤" genuinely cannot see it either.
  const admin = createAdminClient();
  const { error: answersError } = await admin.from("baseball_round_answers").insert(
    roundAnswers.map((round, roundIndex) => ({
      run_id: run.id,
      round_index: roundIndex,
      answer: round.mode === "random" ? randomBaseballAnswer(digitCount) : round.answer,
    })),
  );
  if (answersError) {
    return { success: false, error: "라운드 정답 저장에 실패했습니다" };
  }

  // No turn to assign yet (game hasn't started, no seat_number exists) --
  // ROUND_FINISHED is used here as "no round currently active" rather
  // than a dedicated pre-start value, since the quiz_runs.status is
  // still LOBBY at this point and every reader of this row (state/
  // status routes) branches on that run status first.
  const { error: stateError } = await admin.from("baseball_game_state").insert({
    run_id: run.id,
    current_round_index: 0,
    round_status: "ROUND_FINISHED",
  });
  if (stateError) {
    return { success: false, error: "게임 상태 생성에 실패했습니다" };
  }

  // Team mode: teams are created CONFIRMED up front, same posture as
  // TEAM mode's createTeamRoomAction -- there's no member-authored
  // content to review here either, so the room is start-ready
  // immediately. startBaseballRun assigns seat_number by team-
  // interleaved round-robin once the presenter actually starts.
  if (teamMode && groupCount !== undefined) {
    const groupsResult = await createConfirmedGroups(admin, run.id, groupCount, joinCode);
    if (groupsResult.error) {
      return { success: false, error: groupsResult.error };
    }
  }

  revalidatePath("/admin");
  return { success: true, roomId: room.id };
}
