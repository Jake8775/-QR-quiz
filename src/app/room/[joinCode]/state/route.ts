import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { memberNicknames } from "@/lib/groupMode/slotDraft";

const PARTICIPANT_COOKIE = "qz_participant";

// Lives under /room/[joinCode]/state (not /api/room/...) -- same cookie
// path-scope requirement as heartbeat/route.ts.
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ joinCode: string }> },
) {
  const { joinCode } = await params;
  const cookieStore = await cookies();
  const sessionId = cookieStore.get(PARTICIPANT_COOKIE)?.value;
  if (!sessionId) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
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

  const { data: run } = await admin
    .from("quiz_runs")
    .select("id, status, current_question_index")
    .eq("id", room.active_run_id)
    .maybeSingle();
  if (!run) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  // The cookie's session id is only ever meaningful in combination with the
  // run it's being checked against -- never trust it alone. Intentionally
  // NOT filtered by removed_at here -- a kicked participant's row must
  // still be found so the KICKED branch below can report why, rather than
  // falling through to a bare 404 that looks like a network/room error.
  const { data: participant } = await admin
    .from("participants")
    .select("id, group_id, removed_at, removed_reason")
    .eq("participant_session_id", sessionId)
    .eq("run_id", run.id)
    .maybeSingle();
  if (!participant) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  if (participant.removed_at) {
    return NextResponse.json({ status: "KICKED", reason: participant.removed_reason ?? null });
  }

  if (run.status === "LOBBY") {
    return NextResponse.json({ status: "LOBBY" });
  }

  const { data: currentQuestion } = await admin
    .from("run_questions")
    .select("id, question_text, time_limit_seconds, source_group_id")
    .eq("run_id", run.id)
    .eq("order_index", run.current_question_index)
    .maybeSingle();
  if (!currentQuestion) {
    return NextResponse.json({ status: run.status });
  }

  // Group mode: a participant is a spectator on their own group's
  // question (R2/8-4), and every progression screen always shows who
  // authored the current question (8-3). source_group_id is null for
  // every normal-mode row, so both are undefined there.
  const spectator = Boolean(
    currentQuestion.source_group_id &&
      currentQuestion.source_group_id === participant.group_id,
  );

  // authorGroup (conditional)/options/myAnswer/state each only depend on
  // currentQuestion.id/run.id/participant.id -- safe to run concurrently.
  // state is fetched unconditionally (even outside QUESTION_OPEN) since
  // it's cheap and keeps this batch simple, same precedent as the
  // presenter-side run-status route.
  const [{ data: authorGroup }, { data: options }, { data: myAnswer }, { data: state }] =
    await Promise.all([
      currentQuestion.source_group_id
        ? admin
            .from("groups")
            .select("name, member_snapshot")
            .eq("id", currentQuestion.source_group_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      admin
        .from("run_options")
        .select("id, option_text, order_index")
        .eq("run_question_id", currentQuestion.id)
        .order("order_index", { ascending: true }),
      admin
        .from("answers")
        .select("selected_option_id, is_correct, awarded_points")
        .eq("run_question_id", currentQuestion.id)
        .eq("participant_id", participant.id)
        .maybeSingle(),
      admin
        .from("run_question_states")
        .select("closes_at")
        .eq("run_id", run.id)
        .eq("run_question_id", currentQuestion.id)
        .maybeSingle(),
    ]);

  const authoringGroup: { name: string; members: string[] } | undefined = authorGroup
    ? { name: authorGroup.name, members: memberNicknames(authorGroup.member_snapshot) }
    : undefined;

  if (run.status === "QUESTION_OPEN") {
    return NextResponse.json({
      status: "QUESTION_OPEN",
      question: {
        id: currentQuestion.id,
        text: currentQuestion.question_text,
        options: (options ?? []).map((o) => ({ id: o.id, text: o.option_text })),
        closesAt: state?.closes_at ?? null,
      },
      hasSubmitted: !!myAnswer,
      spectator,
      authoringGroup,
    });
  }

  // LEADERBOARD / FINISHED: reveal the correct option + this round's and
  // overall results.

  // D3: on a group's LAST question's result screen, announce which
  // group is up next (same lookahead as the presenter's run-status
  // route) -- undefined when there's no next question, or the next one
  // shares this question's author group. Takes runId/currentIndex/
  // sourceGroupId as params (not a closure) so it can run inside the
  // same Promise.all as the independent answerKey/leaderboard reads
  // below.
  async function resolveNextAuthoringGroup(
    runId: string,
    currentIndex: number,
    sourceGroupId: string | null,
  ): Promise<{ name: string; members: string[] } | undefined> {
    if (!sourceGroupId) return undefined;
    const { data: nextQuestion } = await admin
      .from("run_questions")
      .select("source_group_id")
      .eq("run_id", runId)
      .eq("order_index", currentIndex + 1)
      .maybeSingle();
    if (!nextQuestion || nextQuestion.source_group_id === sourceGroupId) {
      return undefined;
    }
    const { data: nextGroup } = await admin
      .from("groups")
      .select("name, member_snapshot")
      .eq("id", nextQuestion.source_group_id)
      .maybeSingle();
    return nextGroup
      ? { name: nextGroup.name, members: memberNicknames(nextGroup.member_snapshot) }
      : undefined;
  }

  // answerKey/leaderboard/nextAuthoringGroup are mutually independent --
  // safe to run concurrently.
  const [{ data: answerKey }, leaderboard, nextAuthoringGroup] = await Promise.all([
    admin.from("run_answer_keys").select("correct_option_id").eq("run_question_id", currentQuestion.id).maybeSingle(),
    buildLeaderboard(admin, run.id),
    resolveNextAuthoringGroup(run.id, run.current_question_index, currentQuestion.source_group_id),
  ]);
  const myRank = leaderboard.findIndex(
    (row) => row.participantId === participant.id,
  );

  return NextResponse.json({
    status: run.status,
    question: {
      id: currentQuestion.id,
      text: currentQuestion.question_text,
      options: (options ?? []).map((o) => ({ id: o.id, text: o.option_text })),
      correctOptionId: answerKey?.correct_option_id ?? null,
    },
    myResult: myAnswer
      ? {
          selectedOptionId: myAnswer.selected_option_id,
          isCorrect: myAnswer.is_correct,
          awardedPoints: myAnswer.awarded_points,
        }
      : null,
    leaderboard,
    myRank: myRank === -1 ? null : myRank + 1,
    spectator,
    authoringGroup,
    nextAuthoringGroup,
  });
}

async function buildLeaderboard(
  admin: ReturnType<typeof createAdminClient>,
  runId: string,
) {
  // participants/answers each only depend on runId -- safe to run
  // concurrently.
  const [{ data: participants }, { data: answers }] = await Promise.all([
    admin.from("participants").select("id, nickname").eq("run_id", runId).is("removed_at", null),
    admin.from("answers").select("participant_id, awarded_points").eq("run_id", runId),
  ]);

  const totals = new Map<string, number>();
  for (const p of participants ?? []) totals.set(p.id, 0);
  for (const a of answers ?? []) {
    totals.set(a.participant_id, (totals.get(a.participant_id) ?? 0) + a.awarded_points);
  }

  return (participants ?? [])
    .map((p) => ({
      participantId: p.id,
      nickname: p.nickname,
      totalPoints: totals.get(p.id) ?? 0,
    }))
    .sort((a, b) => b.totalPoints - a.totalPoints);
}
