"use client";

import { useEffect, useRef, useState } from "react";
import { JoinQr } from "./JoinQr";
import { QuestionDashboard } from "./QuestionDashboard";
import { LeaderboardDashboard } from "./LeaderboardDashboard";
import { RankingList } from "./RankingList";
import { ReactionOverlay } from "./ReactionOverlay";
import { GroupModeLobbyDashboard } from "./GroupModeLobbyDashboard";
import { GroupRankingList } from "./GroupRankingList";
import { GameEndActions } from "./GameEndActions";
import { KickParticipantModal } from "./KickParticipantModal";
import { SafetyBackdrop } from "@/components/SafetyBackdrop";
import { startJitteredPolling } from "@/lib/jitteredPolling";

const STATUS_POLL_INTERVAL_MS = 1_000;
const STATUS_POLL_JITTER_MS = 150;

type Participant = { id: string; nickname: string; online: boolean };
type RunStatus =
  | "LOBBY"
  | "QUESTION_OPEN"
  | "REVEALED"
  | "LEADERBOARD"
  | "FINISHED";

type LeaderboardRow = {
  participantId: string;
  nickname: string;
  totalPoints: number;
  correctCount: number;
  answeredQuestions: number;
};

type RunStatusResponse = {
  status: RunStatus;
  mode?: "NORMAL" | "GROUP" | "TEAM" | "SOLO";
  // This room's own team-ness (quiz_runs.team_mode) -- GROUP is always
  // true, SOLO always false, and for NORMAL/TEAM it reflects whatever
  // was picked when THIS room was created (R: 방을 만들 때마다 개인전/
  // 팀전을 다시 선택할 수 있게), not quizzes.mode. Only present once
  // run-status has resolved the room (undefined during the initial
  // "불러오는 중" render).
  isTeamMode?: boolean;
  currentQuestionIndex: number;
  totalQuestions: number;
  participants: Participant[];
  count: number;
  question?: {
    id: string;
    text: string;
    options: { id: string; text: string; count?: number }[];
    closesAt?: string | null;
    timeLimitSeconds?: number | null;
    correctOptionId?: string | null;
  };
  submittedCount?: number;
  correctCount?: number;
  leaderboard?: LeaderboardRow[];
  // Group mode only -- undefined for every normal-mode response.
  authoringGroup?: { name: string; members: string[] };
  nextAuthoringGroup?: { name: string; members: string[] };
  groupScores?: GroupScoreRow[];
  activeParticipantCount?: number;
  spectatorCount?: number;
};

type GroupScoreRow = {
  groupId: string;
  name: string;
  averageScore: number;
  members: { nickname: string; totalPoints: number }[];
};

type GroupData = {
  id: string;
  name: string;
  pin: string;
  status: "DRAFTING" | "SUBMITTED" | "CONFIRMED";
  statusVersion: number;
  rejectionComment: string | null;
  members: { id: string; nickname: string; online: boolean }[];
  slots: {
    id: string;
    slotIndex: number;
    questionText: string;
    options: { tempId: string; optionText: string }[];
    correctOptionTempId: string | null;
    complete: boolean;
    lockedBy: string | null;
    presenterComment: string | null;
    presenterEdited: boolean;
  }[];
  completeCount: number;
  totalSlots: number;
  lastActivityAt: string | null;
};

type GroupsResponse = {
  groups: GroupData[];
  allConfirmed: boolean;
  populatedGroupCount: number;
  settings: { optionsCount: number } | null;
};

export function LobbyClient({
  roomId,
  quizId,
  joinUrl,
  quizTitle,
}: {
  roomId: string;
  quizId: string;
  joinUrl: string;
  quizTitle: string;
}) {
  const [data, setData] = useState<RunStatusResponse | null>(null);
  const [groupsData, setGroupsData] = useState<GroupsResponse | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [kickTarget, setKickTarget] = useState<Participant | null>(null);
  const [kickSubmitting, setKickSubmitting] = useState(false);
  const pollRef = useRef<() => Promise<void>>(async () => {});
  const pollGroupsRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    let cancelled = false;

    async function poll() {
      try {
        const res = await fetch(`/api/admin/rooms/${roomId}/run-status`);
        if (!res.ok) return;
        const json = (await res.json()) as RunStatusResponse;
        if (!cancelled) setData(json);
      } catch {
        // Transient network error — next poll tick will retry.
      }
    }
    pollRef.current = poll;

    poll();
    const stopPolling = startJitteredPolling(poll, STATUS_POLL_INTERVAL_MS, STATUS_POLL_JITTER_MS);
    return () => {
      cancelled = true;
      stopPolling();
    };
  }, [roomId]);

  // Separate poll for the group/PIN dashboard's own data -- only runs
  // while the run is still LOBBY, and only once run-status has told us
  // this room actually has groups to show: GROUP/SOLO always do, and
  // NORMAL/TEAM do too now whenever THIS room was created as team-mode
  // (isTeamMode, from quiz_runs.team_mode -- R: 방을 만들 때마다 개인전/
  // 팀전을 다시 선택할 수 있게, 팀전이면 PIN 안내가 나와야 한다). A
  // non-team NORMAL/TEAM room has isTeamMode=false, so this never fires
  // there, same as before.
  useEffect(() => {
    const hasGroupsToShow = data?.mode === "GROUP" || data?.mode === "SOLO" || data?.isTeamMode === true;
    if (!hasGroupsToShow || data?.status !== "LOBBY") return;
    let cancelled = false;

    async function poll() {
      try {
        const res = await fetch(`/api/admin/rooms/${roomId}/groups`);
        if (!res.ok) return;
        const json = (await res.json()) as GroupsResponse;
        if (!cancelled) setGroupsData(json);
      } catch {
        // Transient network error — next poll tick will retry.
      }
    }
    pollGroupsRef.current = poll;

    poll();
    const stopPolling = startJitteredPolling(poll, STATUS_POLL_INTERVAL_MS, STATUS_POLL_JITTER_MS);
    return () => {
      cancelled = true;
      stopPolling();
    };
  }, [roomId, data?.mode, data?.status, data?.isTeamMode]);

  async function callAction(path: string) {
    setSubmitting(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/admin/rooms/${roomId}/${path}`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok) {
        setActionError(json.error ?? "요청에 실패했습니다");
        return;
      }
      // Reflect the new state immediately instead of waiting up to 3s for
      // the next poll tick -- otherwise a click can look like it did
      // nothing until the following poll (or click) catches up.
      await pollRef.current();
    } catch {
      setActionError("네트워크 오류가 발생했습니다");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleKick({
    reason,
    deleteGroupContent,
  }: {
    reason: string;
    deleteGroupContent: boolean;
  }) {
    if (!kickTarget) return;
    setKickSubmitting(true);
    setActionError(null);
    try {
      const res = await fetch(
        `/api/admin/rooms/${roomId}/participants/${kickTarget.id}/kick`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason, deleteGroupContent }),
        },
      );
      const json = await res.json();
      if (!res.ok) {
        setActionError(json.error ?? "강퇴에 실패했습니다");
        return;
      }
      setKickTarget(null);
      await pollRef.current();
    } catch {
      setActionError("네트워크 오류가 발생했습니다");
    } finally {
      setKickSubmitting(false);
    }
  }

  let content;

  if (!data) {
    content = (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-sm text-zinc-400">불러오는 중...</p>
      </div>
    );
  } else if (
    data.status === "LOBBY" &&
    (data.mode === "GROUP" || data.mode === "SOLO" || data.isTeamMode === true)
  ) {
    content = (
      <div className="flex min-h-screen flex-col px-6 py-8">
        {actionError && (
          <p className="mb-4 text-center text-sm text-red-600">{actionError}</p>
        )}

        {/* QR+title left, big "참가자 N명" right -- same position/size as
            the NORMAL individual-mode branch below (R: 참가자출제전도
            참가자 현재 몇명 들어왔는지 크게 보여줬으면 좋겠어, QR코드
            오른쪽에 동일한 위치와 크기로). Only the count+label sits in
            this 2-column header; the group-card roster (with its own
            "게임 시작" button) stays below, full-width, same as before --
            putting the roster inside a short scroll box here would also
            scroll its start button out of view, unlike the individual
            branch's plain nickname cards which have no button to lose. */}
        <div className="mb-6 grid grid-cols-1 gap-8 lg:grid-cols-2">
          <div className="flex flex-col items-center justify-center gap-4">
            <p className="text-lg text-zinc-500">{quizTitle}</p>
            <JoinQr joinUrl={joinUrl} />
          </div>

          <div className="flex flex-col items-center justify-center gap-4">
            <h2 className="text-2xl font-semibold text-zinc-900 sm:text-3xl">
              참가자 {data.count}명
            </h2>
          </div>
        </div>

        {!groupsData ? (
          <p className="text-center text-sm text-zinc-400">불러오는 중...</p>
        ) : (
          <GroupModeLobbyDashboard
            roomId={roomId}
            groups={groupsData.groups}
            allConfirmed={groupsData.allConfirmed}
            onChanged={() => pollGroupsRef.current()}
            onStart={() => callAction("start")}
            startDisabled={!groupsData.allConfirmed || groupsData.populatedGroupCount < 2}
            startSubmitting={submitting}
            hideGroupMechanics={data.mode === "SOLO"}
            optionsCount={groupsData.settings?.optionsCount ?? 4}
            insufficientGroups={groupsData.populatedGroupCount < 2}
          />
        )}
      </div>
    );
  } else if (data.status === "LOBBY") {
    content = (
      <div className="flex min-h-screen flex-col px-6 py-8">
        {actionError && (
          <p className="mb-4 text-center text-sm text-red-600">{actionError}</p>
        )}

        <div className="grid flex-1 grid-cols-1 gap-8 lg:grid-cols-2">
          <div className="flex flex-col items-center justify-center gap-4">
            <p className="text-lg text-zinc-500">{quizTitle}</p>
            <JoinQr joinUrl={joinUrl} />
          </div>

          <div className="flex flex-col items-center justify-center gap-4">
            <h2 className="text-2xl font-semibold text-zinc-900 sm:text-3xl">
              참가자 {data.count}명
            </h2>
            <div className="max-h-[60vh] w-full max-w-xl overflow-y-auto">
              {data.participants.length === 0 ? (
                <p className="text-center text-lg text-zinc-400">
                  아직 입장한 참가자가 없습니다.
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {data.participants.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-4 py-3 text-lg"
                    >
                      <span
                        className={`h-3 w-3 shrink-0 rounded-full ${
                          p.online ? "bg-green-500" : "bg-zinc-300"
                        }`}
                      />
                      <span className="flex-1 truncate">{p.nickname}</span>
                      <button
                        type="button"
                        onClick={() => setKickTarget(p)}
                        className="shrink-0 text-xs text-red-500 underline hover:text-red-700"
                      >
                        강퇴
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-col items-center gap-2 pt-6">
          <button
            type="button"
            disabled={data.count === 0 || submitting}
            onClick={() => callAction("start")}
            className="rounded-md bg-zinc-900 px-10 py-4 text-xl font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-50"
          >
            퀴즈 시작
          </button>
          {data.count === 0 && (
            <p className="text-sm text-zinc-400">
              참가자가 입장해야 시작할 수 있습니다.
            </p>
          )}
        </div>
      </div>
    );
  } else if (
    (data.status === "QUESTION_OPEN" || data.status === "REVEALED") &&
    data.question
  ) {
    content = (
      <div className="flex min-h-screen flex-col items-center justify-center">
        {actionError && (
          <p className="mb-4 w-full text-center text-sm text-red-600">
            {actionError}
          </p>
        )}
        <QuestionDashboard
          key={data.question.id}
          questionText={data.question.text}
          options={data.question.options}
          closesAt={data.question.closesAt ?? null}
          timeLimitSeconds={data.question.timeLimitSeconds ?? null}
          submittedCount={data.submittedCount ?? 0}
          totalParticipants={data.activeParticipantCount ?? data.count}
          correctCount={data.correctCount}
          currentQuestionIndex={data.currentQuestionIndex}
          totalQuestions={data.totalQuestions}
          revealed={data.status === "REVEALED"}
          correctOptionId={data.question.correctOptionId ?? null}
          onReveal={() => callAction("reveal")}
          onShowRanking={() => callAction("show-ranking")}
          submitting={submitting}
          authoringGroup={data.authoringGroup}
          spectatorCount={data.spectatorCount}
        />
      </div>
    );
  } else if (data.status === "LEADERBOARD") {
    content = (
      <div className="flex min-h-screen flex-col items-center justify-center">
        {actionError && (
          <p className="mb-4 text-sm text-red-600">{actionError}</p>
        )}
        <LeaderboardDashboard
          correctCount={data.correctCount ?? 0}
          totalParticipants={data.activeParticipantCount ?? data.count}
          leaderboard={data.leaderboard ?? []}
          isLastQuestion={
            data.currentQuestionIndex >= data.totalQuestions - 1
          }
          onNext={() => callAction("next")}
          submitting={submitting}
          nextAuthoringGroup={data.nextAuthoringGroup}
          groupScores={data.groupScores}
          spectatorCount={data.spectatorCount}
        />
      </div>
    );
  } else {
    content = (
      <div className="flex min-h-screen flex-col items-center justify-center px-4">
        <h2 className="mb-6 text-3xl font-semibold text-zinc-900 sm:text-4xl">
          퀴즈가 종료되었습니다
        </h2>
        <div
          className={`w-full ${
            data.groupScores ? "grid max-w-6xl grid-cols-1 gap-8 lg:grid-cols-2" : "max-w-3xl"
          }`}
        >
          <div className="flex flex-col gap-2">
            {data.groupScores && (
              <h3 className="text-center text-lg font-medium text-zinc-700">개인 순위</h3>
            )}
            <RankingList leaderboard={data.leaderboard ?? []} />
          </div>
          {data.groupScores && (
            <div className="flex flex-col gap-2">
              <h3 className="text-center text-lg font-medium text-zinc-700">조 순위</h3>
              <GroupRankingList groups={data.groupScores} />
            </div>
          )}
        </div>
        {(data.mode === "SOLO" || data.mode === "GROUP") && (
          <GameEndActions quizId={quizId} />
        )}
      </div>
    );
  }

  return (
    <div className="relative min-h-screen overflow-hidden">
      <SafetyBackdrop />
      <div className="relative">{content}</div>
      <ReactionOverlay roomId={roomId} />
      {kickTarget && (
        <KickParticipantModal
          nickname={kickTarget.nickname}
          showDeleteGroupContentOption={false}
          submitting={kickSubmitting}
          onClose={() => setKickTarget(null)}
          onConfirm={handleKick}
        />
      )}
    </div>
  );
}
