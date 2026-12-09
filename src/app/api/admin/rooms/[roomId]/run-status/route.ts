import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { memberNicknames } from "@/lib/groupMode/slotDraft";
import { buildGroupAwareLeaderboard, buildGroupScores } from "@/lib/groupMode/leaderboard";

const ONLINE_THRESHOLD_MS = 30_000;
// A participant who closed their tab never gets removed from
// `participants` (removal is presenter-initiated only, via the kick
// route) -- but a LOBBY list that keeps showing someone gray-dotted
// forever makes genuinely-left participants indistinguishable from
// briefly-reconnecting ones. Purely a LOBBY-display filter: it never
// touches the DB row, so reconnecting at any time makes them reappear
// on the very next poll. Deliberately much longer than
// ONLINE_THRESHOLD_MS (30s) so a normal brief disconnect never flickers
// someone out of the list.
const LOBBY_STALE_HIDE_MS = 120_000;

export async function GET(
  request: Request,
  { params }: { params: Promise<{ roomId: string }> },
) {
  const { roomId } = await params;
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  // RLS (owner_all on rooms, owner_select on quiz_runs/participants via the
  // rooms join) already scopes every query below to this user's own rooms,
  // so a non-owner's request simply yields no rows rather than needing a
  // manual ownership check here.
  const { data: room } = await supabase
    .from("rooms")
    .select("id, active_run_id, quizzes(mode)")
    .eq("id", roomId)
    .maybeSingle();
  if (!room || !room.active_run_id) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  const quiz = Array.isArray(room.quizzes) ? room.quizzes[0] : room.quizzes;
  const mode = quiz?.mode ?? "NORMAL";

  const { data: run } = await supabase
    .from("quiz_runs")
    .select("id, status, current_question_index, team_mode")
    .eq("id", room.active_run_id)
    .maybeSingle();
  if (!run) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  // participants and the totalQuestions count each only depend on
  // already-resolved ids (not on each other) -- safe to run concurrently.
  const [{ data: participants }, { count: totalQuestions }] = await Promise.all([
    supabase
      .from("participants")
      .select("id, nickname, joined_at, last_seen_at")
      .eq("run_id", room.active_run_id)
      // Kicked participants must never resurface anywhere -- lobby list,
      // mid-game denominators, leaderboards.
      .is("removed_at", null)
      .order("joined_at", { ascending: true }),
    supabase.from("run_questions").select("id", { count: "exact", head: true }).eq("run_id", run.id),
  ]);

  const now = Date.now();
  const participantsWithStatus = (participants ?? []).map((p) => ({
    id: p.id,
    nickname: p.nickname,
    online: now - new Date(p.last_seen_at).getTime() < ONLINE_THRESHOLD_MS,
  }));

  const base = {
    status: run.status,
    mode,
    currentQuestionIndex: run.current_question_index,
    totalQuestions: totalQuestions ?? 0,
    participants: participantsWithStatus,
    count: participantsWithStatus.length,
  };
  // LOBBY-only view: drops long-gone participants from the list/count a
  // presenter actually looks at, without touching the DB row or the
  // `base` figures other statuses rely on for scoring denominators.
  const lobbyParticipants = (participants ?? [])
    .filter((p) => now - new Date(p.last_seen_at).getTime() < LOBBY_STALE_HIDE_MS)
    .map((p) => ({
      id: p.id,
      nickname: p.nickname,
      online: now - new Date(p.last_seen_at).getTime() < ONLINE_THRESHOLD_MS,
    }));
  const lobbyBase = {
    ...base,
    participants: lobbyParticipants,
    count: lobbyParticipants.length,
  };

  // GROUP/SOLO both need the per-group-excluded answeredQuestions count
  // (R2 -- a participant never answers their own group's/their own
  // questions). The presenter-authored team variant needs the
  // group-average scores but not that correction, since every team
  // participant answers every question -- driven by this room's own
  // quiz_runs.team_mode now (R: 방을 만들 때마다 개인전/팀전을 다시 선택할
  // 수 있게) rather than quizzes.mode === 'TEAM', since the same
  // NORMAL/TEAM-authored quiz content can become either kind of room.
  const usesGroupAwareLeaderboard = mode === "GROUP" || mode === "SOLO";
  // This room's own team-ness (quiz_runs.team_mode), exposed to the
  // client so LobbyClient can show the PIN-management dashboard for a
  // team-mode NORMAL/TEAM room too -- not just GROUP/SOLO (R: 진행자출제전
  // 만들어진 방에서 팀전으로 하면 pin번호 안내없는 버그). GROUP rooms are
  // always team-mode by definition (every participant must pick a group);
  // SOLO rooms never are (each participant gets their own 1-person group,
  // no PIN step at all) -- both already have dedicated UI branches below
  // that don't need this flag, so it's really only meaningful for
  // NORMAL/TEAM here.
  const isTeamMode = mode === "GROUP" || ((mode === "NORMAL" || mode === "TEAM") && run.team_mode === true);
  // Identical formula to isTeamMode above (SOLO never matches either) --
  // kept as its own name since this one specifically gates
  // buildGroupScores, not the LobbyClient UI branch.
  const usesGroupScores = isTeamMode;

  if (run.status === "LOBBY" || run.status === "FINISHED") {
    if (run.status === "FINISHED") {
      // leaderboard and groupScores both only depend on run.id -- safe to
      // build concurrently.
      const [leaderboard, groupScores] = await Promise.all([
        usesGroupAwareLeaderboard
          ? buildGroupAwareLeaderboard(supabase, run.id)
          : buildLeaderboard(supabase, run.id),
        usesGroupScores ? buildGroupScores(supabase, run.id) : Promise.resolve(undefined),
      ]);
      return NextResponse.json({ ...base, isTeamMode, leaderboard, groupScores });
    }
    return NextResponse.json({ ...lobbyBase, isTeamMode });
  }

  const { data: currentQuestion } = await supabase
    .from("run_questions")
    .select("id, question_text, time_limit_seconds, source_group_id")
    .eq("run_id", run.id)
    .eq("order_index", run.current_question_index)
    .maybeSingle();
  if (!currentQuestion) {
    return NextResponse.json(base);
  }

  // authorGroup (conditional)/options/state/submittedCount each only
  // depend on currentQuestion.id/run.id -- safe to run concurrently.
  const [{ data: authorGroup }, { data: options }, { data: state }, { count: submittedCount }] =
    await Promise.all([
      currentQuestion.source_group_id
        ? supabase
            .from("groups")
            .select("name, member_snapshot")
            .eq("id", currentQuestion.source_group_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      supabase
        .from("run_options")
        .select("id, option_text, order_index")
        .eq("run_question_id", currentQuestion.id)
        .order("order_index", { ascending: true }),
      supabase
        .from("run_question_states")
        .select("opened_at, closes_at, closed_at")
        .eq("run_id", run.id)
        .eq("run_question_id", currentQuestion.id)
        .maybeSingle(),
      supabase.from("answers").select("id", { count: "exact", head: true }).eq("run_question_id", currentQuestion.id),
    ]);

  // Group mode: every progression screen always shows who authored the
  // current question (8-3). source_group_id is null for every
  // normal-mode row, so this stays undefined there.
  const authoringGroup: { name: string; members: string[] } | undefined = authorGroup
    ? { name: authorGroup.name, members: memberNicknames(authorGroup.member_snapshot) }
    : undefined;

  // Members of the authoring group can't answer their own question (the
  // answer route's spectator guard blocks them) -- so the "N/M" denominator
  // shown on the presenter's question/reveal/leaderboard screens should
  // exclude them. base.count (the full-run participant count used by the
  // lobby's participant-list panel) stays untouched; this is a separate
  // display-only figure.
  const spectatorCount = authoringGroup?.members.length ?? 0;
  const activeParticipantCount = base.count - spectatorCount;

  if (run.status === "QUESTION_OPEN") {
    return NextResponse.json({
      ...base,
      question: {
        id: currentQuestion.id,
        text: currentQuestion.question_text,
        options: (options ?? []).map((o) => ({
          id: o.id,
          text: o.option_text,
        })),
        closesAt: state?.closes_at ?? null,
        timeLimitSeconds: currentQuestion.time_limit_seconds,
      },
      submittedCount: submittedCount ?? 0,
      authoringGroup,
      activeParticipantCount,
      spectatorCount,
    });
  }

  // run_answer_keys has zero RLS policies for any role, including the
  // owning presenter -- only the service-role client can read it.
  // Ownership of currentQuestion was already proven via the RLS read above.
  const admin = createAdminClient();
  // answerKey and roundAnswers each only depend on currentQuestion.id --
  // safe to run concurrently.
  const [{ data: answerKey }, { data: roundAnswers }] = await Promise.all([
    admin.from("run_answer_keys").select("correct_option_id").eq("run_question_id", currentQuestion.id).maybeSingle(),
    supabase.from("answers").select("selected_option_id, is_correct").eq("run_question_id", currentQuestion.id),
  ]);
  const correctCount = (roundAnswers ?? []).filter((a) => a.is_correct).length;

  if (run.status === "REVEALED") {
    const counts = new Map<string, number>();
    for (const a of roundAnswers ?? []) {
      counts.set(a.selected_option_id, (counts.get(a.selected_option_id) ?? 0) + 1);
    }

    return NextResponse.json({
      ...base,
      question: {
        id: currentQuestion.id,
        text: currentQuestion.question_text,
        options: (options ?? []).map((o) => ({
          id: o.id,
          text: o.option_text,
          count: counts.get(o.id) ?? 0,
        })),
        correctOptionId: answerKey?.correct_option_id ?? null,
      },
      correctCount,
      submittedCount: submittedCount ?? 0,
      authoringGroup,
      activeParticipantCount,
      spectatorCount,
    });
  }

  // D3: on a group's LAST question's result screen, announce which
  // group is up next -- this is the only point where "next group" can
  // be shown without touching quiz_runs.status or run timing, since the
  // next run_questions row's source_group_id is already knowable here by
  // just reading ahead one order_index. Takes runId/currentIndex/
  // sourceGroupId as params (rather than closing over currentQuestion/run)
  // since TS can't carry the outer early-return narrowing into a nested
  // function.
  async function resolveNextAuthoringGroup(
    runId: string,
    currentIndex: number,
    sourceGroupId: string | null,
  ): Promise<{ name: string; members: string[] } | undefined> {
    if (!sourceGroupId) return undefined;
    const { data: nextQuestion } = await supabase
      .from("run_questions")
      .select("source_group_id")
      .eq("run_id", runId)
      .eq("order_index", currentIndex + 1)
      .maybeSingle();
    if (!nextQuestion || nextQuestion.source_group_id === sourceGroupId) {
      return undefined;
    }
    const { data: nextGroup } = await supabase
      .from("groups")
      .select("name, member_snapshot")
      .eq("id", nextQuestion.source_group_id)
      .maybeSingle();
    return nextGroup
      ? { name: nextGroup.name, members: memberNicknames(nextGroup.member_snapshot) }
      : undefined;
  }

  // leaderboard/groupScores (run.id only) and nextAuthoringGroup
  // (currentQuestion/run.current_question_index only) are mutually
  // independent -- safe to run concurrently.
  const [leaderboard, groupScores, nextAuthoringGroup] = await Promise.all([
    usesGroupAwareLeaderboard
      ? buildGroupAwareLeaderboard(supabase, run.id)
      : buildLeaderboard(supabase, run.id),
    usesGroupScores ? buildGroupScores(supabase, run.id) : Promise.resolve(undefined),
    resolveNextAuthoringGroup(run.id, run.current_question_index, currentQuestion.source_group_id),
  ]);

  return NextResponse.json({
    ...base,
    question: {
      id: currentQuestion.id,
      text: currentQuestion.question_text,
      options: (options ?? []).map((o) => ({ id: o.id, text: o.option_text })),
      correctOptionId: answerKey?.correct_option_id ?? null,
    },
    correctCount,
    submittedCount: submittedCount ?? 0,
    leaderboard,
    groupScores,
    authoringGroup,
    nextAuthoringGroup,
    activeParticipantCount,
    spectatorCount,
  });
}

async function buildLeaderboard(
  supabase: Awaited<ReturnType<typeof createClient>>,
  runId: string,
) {
  // participants/answers/answeredQuestions count each only depend on
  // runId -- safe to run concurrently.
  const [{ data: participants }, { data: answers }, { count: answeredQuestions }] = await Promise.all([
    supabase.from("participants").select("id, nickname").eq("run_id", runId),
    supabase
      .from("answers")
      .select("participant_id, awarded_points, is_correct")
      .eq("run_id", runId),
    supabase
      .from("run_question_states")
      .select("id", { count: "exact", head: true })
      .eq("run_id", runId)
      .not("closed_at", "is", null),
  ]);

  const totals = new Map<string, number>();
  const correctCounts = new Map<string, number>();
  for (const p of participants ?? []) {
    totals.set(p.id, 0);
    correctCounts.set(p.id, 0);
  }
  for (const a of answers ?? []) {
    totals.set(a.participant_id, (totals.get(a.participant_id) ?? 0) + a.awarded_points);
    if (a.is_correct) {
      correctCounts.set(a.participant_id, (correctCounts.get(a.participant_id) ?? 0) + 1);
    }
  }

  return (participants ?? [])
    .map((p) => ({
      participantId: p.id,
      nickname: p.nickname,
      totalPoints: totals.get(p.id) ?? 0,
      correctCount: correctCounts.get(p.id) ?? 0,
      answeredQuestions: answeredQuestions ?? 0,
    }))
    .sort((a, b) => b.totalPoints - a.totalPoints);
}
