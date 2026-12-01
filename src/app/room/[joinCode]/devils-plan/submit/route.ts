import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveExpiredAttempt } from "@/lib/devilsPlan/resolveExpiredAttempt";
import { finishRound } from "@/lib/devilsPlan/advanceRound";
import { buildExpression, isValidCellSelection } from "@/lib/devilsPlan/judge";
import { cellSelectionSchema } from "@/lib/validation/devilsPlan";

const PARTICIPANT_COOKIE = "qz_participant";
const requestSchema = z.object({ cellIndices: z.array(z.number()) });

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
  const parsedBody = requestSchema.safeParse(body);
  if (!parsedBody.success) {
    return NextResponse.json({ error: "잘못된 요청입니다" }, { status: 400 });
  }
  const parsedCells = cellSelectionSchema.safeParse(parsedBody.data);
  if (!parsedCells.success) {
    return NextResponse.json(
      { error: parsedCells.error.issues[0]?.message ?? "잘못된 입력입니다" },
      { status: 400 },
    );
  }
  const { cellIndices } = parsedCells.data;
  if (!isValidCellSelection(cellIndices)) {
    return NextResponse.json({ error: "잘못된 입력입니다" }, { status: 400 });
  }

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
    return NextResponse.json(
      { error: "지금은 답을 제출할 수 없습니다" },
      { status: 409 },
    );
  }

  const { data: participant } = await admin
    .from("participants")
    .select("id")
    .eq("participant_session_id", sessionId)
    .eq("run_id", runId)
    .maybeSingle();
  if (!participant) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const { data: settings } = await admin
    .from("devils_plan_settings")
    .select("round_count, correct_points, wrong_points")
    .eq("run_id", runId)
    .maybeSingle();
  if (!settings) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  // The deadline is enforced using server time -- resolveExpiredAttempt
  // already converts an expired-but-unsubmitted attempt into a timeout
  // before this submission is even looked at, same "server clock, not
  // client" principle as answer/route.ts's closes_at check.
  const state = await resolveExpiredAttempt(admin, runId);
  if (!state) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  if (state.round_status !== "CLAIMED" || state.holder_participant_id !== participant.id) {
    return NextResponse.json(
      { error: "지금은 제출할 수 없습니다" },
      { status: 409 },
    );
  }

  // A double-click or network retry can send two submit requests that
  // both pass the check above before either one has released the
  // lock -- claim status_version via CAS first (round_status stays
  // CLAIMED; only the version bumps) so exactly one request proceeds to
  // judge+insert below, same pattern claim/route.ts uses to win the
  // initial lock.
  const { data: claimedState, error: claimError } = await admin
    .from("devils_plan_game_state")
    .update({ status_version: state.status_version + 1, updated_at: new Date().toISOString() })
    .eq("run_id", runId)
    .eq("status_version", state.status_version)
    .eq("round_status", "CLAIMED")
    .eq("holder_participant_id", participant.id)
    .select("*")
    .maybeSingle();
  if (claimError || !claimedState) {
    return NextResponse.json({ error: "이미 처리된 제출입니다" }, { status: 409 });
  }

  const { data: round } = await admin
    .from("devils_plan_rounds")
    .select("terms")
    .eq("run_id", runId)
    .eq("round_index", state.current_round_index)
    .maybeSingle();
  if (!round) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const expr = buildExpression(round.terms, cellIndices);

  // Match by the submitted cell order's membership in cellIndexOptions,
  // not by a display_expression string match: after generateRound's
  // physical-cell-set dedup, one AnswerCombo row's display_expression
  // is only one of (possibly) two valid click orders for the same 3
  // physical cells (e.g. the stored row might be "6+4-6" while clicking
  // j/k in the opposite order produces "6-6+4") -- both orders must
  // still resolve to that same row. cellIndexOptions carries every
  // valid order, so look the row up by cellIndices membership there,
  // then CAS-consume it by id.
  const { data: candidateRows } = await admin
    .from("devils_plan_round_answers")
    .select("id, cell_index_options")
    .eq("run_id", runId)
    .eq("round_index", state.current_round_index)
    .is("consumed_at", null);

  const matchedRow = (candidateRows ?? []).find((row) =>
    row.cell_index_options.some(
      (option: number[]) =>
        option.length === 3 && option.every((n: number, idx: number) => n === cellIndices[idx]),
    ),
  );

  // CAS consumption: this UPDATE's success/failure IS the correct/wrong
  // decision. Postgres serializes concurrent UPDATEs on the same row,
  // so if two participants submit a cell order matching the same row at
  // the same instant, exactly one of these succeeds -- the other sees 0
  // rows affected and is scored WRONG, covering both "never a valid
  // answer" and "someone else just consumed it" (R8, confirmed with the
  // user: re-submitting an already-revealed combo scores as wrong) with
  // the same code path.
  let consumedRow: { id: string } | null = null;
  if (matchedRow) {
    const { data } = await admin
      .from("devils_plan_round_answers")
      .update({ consumed_at: new Date().toISOString(), consumed_by_participant_id: participant.id })
      .eq("id", matchedRow.id)
      .is("consumed_at", null)
      .select("id")
      .maybeSingle();
    consumedRow = data ?? null;
  }

  const isCorrect = !!consumedRow;
  const pointsDelta = isCorrect ? settings.correct_points : settings.wrong_points;

  const { error: attemptError } = await admin.from("devils_plan_attempts").insert({
    run_id: runId,
    round_index: state.current_round_index,
    participant_id: participant.id,
    cell_indices: cellIndices,
    display_expression: expr,
    result: isCorrect ? "CORRECT" : "WRONG",
    points_delta: pointsDelta,
  });
  if (attemptError) {
    return NextResponse.json({ error: "제출에 실패했습니다" }, { status: 500 });
  }

  await admin
    .from("devils_plan_attempt_locks")
    .delete()
    .eq("run_id", runId)
    .eq("holder_participant_id", participant.id);

  if (isCorrect) {
    const { count: remaining } = await admin
      .from("devils_plan_round_answers")
      .select("id", { count: "exact", head: true })
      .eq("run_id", runId)
      .eq("round_index", state.current_round_index)
      .is("consumed_at", null);

    if ((remaining ?? 0) === 0) {
      const result = await finishRound(admin, runId, claimedState);
      if (result.error) {
        return NextResponse.json({ error: result.error }, { status: 500 });
      }
      return NextResponse.json({ ok: true, isCorrect, pointsDelta, roundFinished: true });
    }
  }

  // Wrong answer, or correct but answers remain: reopen the lock for
  // the next claimant (CAS -- if this races with another resolver, the
  // 0-row outcome is fine to ignore since the state is already correct
  // either way).
  await admin
    .from("devils_plan_game_state")
    .update({
      round_status: "OPEN",
      holder_participant_id: null,
      claimed_at: null,
      claim_expires_at: null,
      status_version: claimedState.status_version + 1,
      updated_at: new Date().toISOString(),
    })
    .eq("run_id", runId)
    .eq("status_version", claimedState.status_version);

  return NextResponse.json({ ok: true, isCorrect, pointsDelta, roundFinished: false });
}
