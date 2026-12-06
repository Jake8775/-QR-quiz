import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveExpiredRound } from "@/lib/mathTowerGame/resolveExpiredRound";
import { finishRound } from "@/lib/mathTowerGame/advanceRound";
import { buildExpression, isValidBlockSelection } from "@/lib/mathTowerGame/judge";
import { computeMathTowerAwardedPoints } from "@/lib/mathTowerGame/scoring";
import {
  fetchRoundProgressRows,
  haveAllParticipantsFinished,
  haveAllTeamsFinished,
} from "@/lib/mathTowerGame/progress";
import { blockSelectionSchema } from "@/lib/validation/mathTowerGame";

const PARTICIPANT_COOKIE = "qz_participant";

// Unlike devils-plan's claim+submit two-route dance, math-tower has
// exactly one route: there is no lock to acquire first (R: 락 없는
// 동시제출형 -- 여러명이 동시에 시도권을 가져도 된다). Every participant
// may submit the instant the round is OPEN; Postgres serializes the
// concurrent INSERTs below so correctness never depends on a
// client-side "it's my turn" check.
export async function POST(
  request: Request,
  { params }: { params: Promise<{ joinCode: string }> },
) {
  const { joinCode } = await params;
  const cookieStore = await cookies();
  const sessionId = cookieStore.get(PARTICIPANT_COOKIE)?.value;
  if (!sessionId) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = blockSelectionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "잘못된 입력입니다" },
      { status: 400 },
    );
  }
  const { blockIndices } = parsed.data;

  const admin = createAdminClient();

  const { data: room } = await admin
    .from("rooms")
    .select("active_run_id")
    .eq("public_join_code", joinCode)
    .maybeSingle();
  if (!room || !room.active_run_id) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  const runId = room.active_run_id;

  const { data: run } = await admin
    .from("quiz_runs")
    .select("id, status")
    .eq("id", runId)
    .maybeSingle();
  if (!run || run.status !== "QUESTION_OPEN") {
    return NextResponse.json({ error: "지금은 답을 제출할 수 없습니다" }, { status: 409 });
  }

  const { data: participant } = await admin
    .from("participants")
    .select("id, group_id")
    .eq("participant_session_id", sessionId)
    .eq("run_id", runId)
    .maybeSingle();
  if (!participant) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const { data: settings } = await admin
    .from("math_tower_settings")
    .select("round_count, time_limit_seconds, correct_points, wrong_points")
    .eq("run_id", runId)
    .maybeSingle();
  if (!settings) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  // The deadline is enforced using server time -- resolveExpiredRound
  // already converts an expired-but-open round into ROUND_FINISHED
  // before this submission is even looked at.
  const state = await resolveExpiredRound(admin, runId);
  if (!state) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  if (state.round_status !== "OPEN") {
    return NextResponse.json({ error: "지금은 제출할 수 없습니다" }, { status: 409 });
  }

  const { data: round } = await admin
    .from("math_tower_rounds")
    .select("blocks, layer_count")
    .eq("run_id", runId)
    .eq("round_index", state.current_round_index)
    .maybeSingle();
  if (!round) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  if (!isValidBlockSelection(blockIndices, round.layer_count, round.blocks.length)) {
    return NextResponse.json({ error: "잘못된 입력입니다" }, { status: 400 });
  }

  // Match by the submitted block order's membership in
  // blockIndexOptions, not by a display_expression string match -- same
  // "order-independent cell/block membership" rationale as devils-plan
  // (one AnswerCombo row's displayExpression is only one of possibly
  // several valid click orders for the same physical blocks).
  const { data: candidateRows } = await admin
    .from("math_tower_round_answers")
    .select("id, display_expression, block_index_options")
    .eq("run_id", runId)
    .eq("round_index", state.current_round_index);

  const totalAnswerCount = candidateRows?.length ?? 0;
  const isTeamMode = participant.group_id !== null;

  // Server-side guard: a participant/team that has already solved every
  // combo this round must be blocked here, before any WRONG penalty or
  // isDuplicate no-op -- client-side disabling (canInteract/allSolved on
  // MathTowerAttemptBanner) only hides the UI, it doesn't stop a
  // different session, a refresh, or a direct API call from still
  // submitting and eating a WRONG penalty (R: 다 맞춘 참가자/팀은 더 이상
  // 제출 못 하게 막아야 한다). Reuses the same haveAllParticipantsFinished/
  // haveAllTeamsFinished helpers the end-condition(B) check below already
  // uses, just scoped to this one participant/team's key instead of every
  // key in the room.
  const guardProgressRows = await fetchRoundProgressRows(admin, runId, state.current_round_index);
  const alreadySolvedAll = isTeamMode
    ? haveAllTeamsFinished(guardProgressRows, [participant.group_id!], totalAnswerCount)
    : haveAllParticipantsFinished(guardProgressRows, [participant.id], totalAnswerCount);
  if (alreadySolvedAll) {
    return NextResponse.json(
      { error: "이미 모든 정답을 맞혔습니다. 라운드 종료까지 기다려주세요" },
      { status: 409 },
    );
  }

  const expr = buildExpression(round.blocks, blockIndices);

  const matchedAnswer = (candidateRows ?? []).find((row) =>
    row.block_index_options.some(
      (option: number[]) =>
        option.length === blockIndices.length &&
        option.every((n: number, idx: number) => n === blockIndices[idx]),
    ),
  );

  if (!matchedAnswer) {
    // Genuinely wrong -- no combo matches these blocks at all. This is
    // the only case that gets the wrong_points penalty (R: 매칭 row
    // 자체가 없는 경우만 오답 감점 대상).
    const { error: attemptError } = await admin.from("math_tower_attempts").insert({
      run_id: runId,
      round_index: state.current_round_index,
      participant_id: participant.id,
      group_id: isTeamMode ? participant.group_id : null,
      block_indices: blockIndices,
      display_expression: expr,
      result: "WRONG",
      points_delta: settings.wrong_points,
    });
    if (attemptError) {
      return NextResponse.json({ error: "제출에 실패했습니다" }, { status: 500 });
    }
    return NextResponse.json({
      ok: true,
      isCorrect: false,
      isDuplicate: false,
      pointsDelta: settings.wrong_points,
    });
  }

  const minPoints = Math.round(settings.correct_points * 0.5);
  const awardedPoints = computeMathTowerAwardedPoints(
    new Date(),
    new Date(state.round_opened_at),
    settings.time_limit_seconds,
    settings.correct_points,
    minPoints,
  );

  // This INSERT's success/failure IS the "first time" vs "already
  // solved" decision -- individual mode is deduped by
  // (answer_id, participant_id), team mode by (answer_id, group_id), so
  // the matching unique index decides which axis applies (R: 참가자/팀별
  // 독립 진행 -- 다른 사람/팀이 이미 맞혔어도 이 INSERT는 그대로 성공한다).
  const { error: progressError } = await admin.from("math_tower_answer_progress").insert({
    run_id: runId,
    round_index: state.current_round_index,
    answer_id: matchedAnswer.id,
    participant_id: participant.id,
    group_id: isTeamMode ? participant.group_id : null,
    points_awarded: awardedPoints,
  });
  const isDuplicate = progressError?.code === "23505";

  if (progressError && !isDuplicate) {
    return NextResponse.json({ error: "제출에 실패했습니다" }, { status: 500 });
  }

  if (isDuplicate) {
    // Already credited (by me, or by my team) -- completely void, not
    // scored either way (R: 완전히 무효 처리, 오답감점도 추가정답점수도
    // 없이 "이미 맞힌 정답입니다" 안내만). No math_tower_attempts row is
    // written for this submission.
    return NextResponse.json({
      ok: true,
      isCorrect: false,
      isDuplicate: true,
      pointsDelta: 0,
    });
  }

  const { error: attemptError } = await admin.from("math_tower_attempts").insert({
    run_id: runId,
    round_index: state.current_round_index,
    participant_id: participant.id,
    group_id: isTeamMode ? participant.group_id : null,
    block_indices: blockIndices,
    display_expression: expr,
    result: "CORRECT",
    points_delta: awardedPoints,
  });
  if (attemptError) {
    return NextResponse.json({ error: "제출에 실패했습니다" }, { status: 500 });
  }

  // End condition (B): "모든 참가자/팀이 각자 전체 조합을 다 맞춘 경우" (R:
  // 모든 참가자가 모든 정답 조합을 다 맞춘 경우 -- 팀전에선 "모든 조"로
  // 교체). Re-fetch progress including this just-inserted row.
  const progressRows = await fetchRoundProgressRows(admin, runId, state.current_round_index);

  let everyoneFinished = false;
  if (isTeamMode) {
    // Only teams with at least one PARTICIPANT count -- createConfirmedGroups
    // pre-creates groupCount groups up front, before anyone has joined/
    // picked a team via PIN, so a group nobody ever joined would never
    // have any progress rows and would permanently block this check
    // (0 >= totalAnswerCount is never true), silently preventing the
    // round from ever auto-finishing (R: 모든 조가 정답을 모두 맞혔는데
    // 라운드가 자동종료되지 않는 버그). The `groups` table itself has no
    // member count, so derive "occupied" group ids from participants.
    const { data: occupiedParticipants } = await admin
      .from("participants")
      .select("group_id")
      .eq("run_id", runId)
      .not("group_id", "is", null);
    const occupiedGroupIds = [...new Set((occupiedParticipants ?? []).map((p) => p.group_id!))];
    everyoneFinished = haveAllTeamsFinished(progressRows, occupiedGroupIds, totalAnswerCount);
  } else {
    const { data: participants } = await admin
      .from("participants")
      .select("id")
      .eq("run_id", runId)
      .is("group_id", null);
    everyoneFinished = haveAllParticipantsFinished(
      progressRows,
      (participants ?? []).map((p) => p.id),
      totalAnswerCount,
    );
  }

  if (everyoneFinished) {
    const result = await finishRound(admin, runId, state);
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: 500 });
    }
    return NextResponse.json({
      ok: true,
      isCorrect: true,
      isDuplicate: false,
      pointsDelta: awardedPoints,
      roundFinished: true,
    });
  }

  return NextResponse.json({
    ok: true,
    isCorrect: true,
    isDuplicate: false,
    pointsDelta: awardedPoints,
    roundFinished: false,
  });
}
