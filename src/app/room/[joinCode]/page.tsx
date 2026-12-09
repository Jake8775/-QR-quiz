import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { NicknameForm } from "./_components/NicknameForm";
import { WaitingRoom } from "./_components/WaitingRoom";
import { GroupJoinFlow } from "./_components/GroupJoinFlow";
import { GroupWorkspace } from "./_components/GroupWorkspace";
import { KickedNotice } from "./_components/KickedNotice";
import { BaseballParticipantClient } from "./_components/baseball/BaseballParticipantClient";
import { DevilsPlanParticipantClient } from "./_components/devilsPlan/DevilsPlanParticipantClient";
import { CubeParticipantClient } from "./_components/cube/CubeParticipantClient";
import { MathTowerParticipantClient } from "./_components/mathTower/MathTowerParticipantClient";

const PARTICIPANT_COOKIE = "qz_participant";

export default async function RoomPage({
  params,
}: {
  params: Promise<{ joinCode: string }>;
}) {
  const { joinCode } = await params;
  const admin = createAdminClient();

  const { data: room } = await admin
    .from("rooms")
    .select(
      "active_run_id, quizzes(title, mode, math_subgame), quiz_runs!quiz_runs_room_id_fkey(id, team_mode)",
    )
    .eq("public_join_code", joinCode)
    .maybeSingle();

  if (!room || !room.active_run_id) {
    return (
      <div className="flex flex-1 items-center justify-center bg-zinc-50 px-4">
        <p className="text-sm text-zinc-500">존재하지 않는 방입니다.</p>
      </div>
    );
  }

  const quiz = Array.isArray(room.quizzes) ? room.quizzes[0] : room.quizzes;
  const quizTitle = quiz?.title ?? "";
  // Exactly one quiz_run exists per room in this codebase (same
  // precedent as admin/queries.ts) -- find the one matching
  // active_run_id specifically, since the embedded array could in
  // theory contain more than one row if this room were ever reused
  // (it isn't yet, but being precise here costs nothing).
  const runs = Array.isArray(room.quiz_runs) ? room.quiz_runs : room.quiz_runs ? [room.quiz_runs] : [];
  const activeRun = runs.find((r) => r.id === room.active_run_id);
  // GROUP's own join-flow is unaffected by team_mode (GROUP rooms never
  // set it) -- the presenter-authored team flow is now driven by this
  // room's own quiz_runs.team_mode (R: 방을 만들 때마다 개인전/팀전을 다시
  // 선택할 수 있게) instead of quizzes.mode === 'TEAM', since the same
  // NORMAL/TEAM-authored quiz content can now become either kind of
  // room regardless of which mode it was first saved under. GROUP and
  // SOLO both route a DRAFTING group into the authoring workspace --
  // SOLO's own 1-person group is created directly at join time (see
  // joinRoomAction), so no PIN step is needed first.
  const usesGroupJoinFlow =
    quiz?.mode === "GROUP" ||
    ((quiz?.mode === "NORMAL" || quiz?.mode === "TEAM") && activeRun?.team_mode === true);
  const usesWorkspace = quiz?.mode === "GROUP" || quiz?.mode === "SOLO";
  // MATH_GAME team mode reuses the exact same group+PIN picker as GROUP/
  // TEAM (teams are pre-created/CONFIRMED by createBaseballRoomAction/
  // createCubeRoomAction/createDevilsPlanRoomAction/
  // createMathTowerRoomAction, or their reuse{Game}RoomAction
  // counterparts, when teamMode is on -- see createConfirmedGroups), now
  // driven by this room's own quiz_runs.team_mode rather than the
  // quiz's math_game_team_mode (which only ever reflects the mode this
  // content was first created under).
  const mathGameUsesGroupJoinFlow = quiz?.mode === "MATH_GAME" && activeRun?.team_mode === true;

  const cookieStore = await cookies();
  const sessionId = cookieStore.get(PARTICIPANT_COOKIE)?.value;

  if (sessionId) {
    // A session cookie is only ever meaningful in combination with the
    // run it's checked against -- re-derive the run from the URL's
    // joinCode and cross-check, never trust the cookie value alone.
    const { data: participant } = await admin
      .from("participants")
      .select("nickname, group_id, groups(status), removed_at, removed_reason")
      .eq("participant_session_id", sessionId)
      .eq("run_id", room.active_run_id)
      .maybeSingle();

    if (participant) {
      // Checked before every other branch below -- a kicked participant
      // is still "found" by the lookup above (soft-deleted, not gone),
      // so without this they'd otherwise fall through into whichever
      // game/mode screen their stale group_id/nickname still resolves
      // to.
      if (participant.removed_at) {
        return <KickedNotice reason={participant.removed_reason ?? null} />;
      }
      // Must run before the three MATH_GAME branches below -- a
      // team-mode participant who hasn't picked a team yet needs the
      // PIN picker first, exactly like GROUP/TEAM. Unreachable (always
      // false) for every MATH_GAME room created before this feature,
      // since math_game_team_mode defaults to false.
      if (mathGameUsesGroupJoinFlow && !participant.group_id) {
        return <GroupJoinFlow joinCode={joinCode} quizTitle={quizTitle} />;
      }
      if (quiz?.mode === "MATH_GAME" && quiz.math_subgame === "DEVILS_PLAN") {
        return (
          <DevilsPlanParticipantClient
            joinCode={joinCode}
            quizTitle={quizTitle}
            nickname={participant.nickname}
          />
        );
      }
      if (quiz?.mode === "MATH_GAME" && quiz.math_subgame === "CUBE_SPATIAL") {
        return (
          <CubeParticipantClient
            joinCode={joinCode}
            quizTitle={quizTitle}
            nickname={participant.nickname}
          />
        );
      }
      if (quiz?.mode === "MATH_GAME" && quiz.math_subgame === "MATH_TOWER") {
        return (
          <MathTowerParticipantClient
            joinCode={joinCode}
            quizTitle={quizTitle}
            nickname={participant.nickname}
          />
        );
      }
      if (quiz?.mode === "MATH_GAME") {
        return (
          <BaseballParticipantClient
            joinCode={joinCode}
            quizTitle={quizTitle}
            nickname={participant.nickname}
          />
        );
      }
      if (usesGroupJoinFlow && !participant.group_id) {
        return <GroupJoinFlow joinCode={joinCode} quizTitle={quizTitle} />;
      }
      const group = Array.isArray(participant.groups)
        ? participant.groups[0]
        : participant.groups;
      if (usesWorkspace && group?.status === "DRAFTING") {
        return <GroupWorkspace joinCode={joinCode} />;
      }
      return (
        <WaitingRoom
          joinCode={joinCode}
          quizTitle={quizTitle}
          nickname={participant.nickname}
        />
      );
    }
  }

  return <NicknameForm joinCode={joinCode} quizTitle={quizTitle} />;
}
