"use client";

import { useEffect, useRef, useState } from "react";
import { JoinQr } from "../JoinQr";
import { GameEndActions } from "../GameEndActions";
import { GroupModeLobbyDashboard } from "../GroupModeLobbyDashboard";
import { GameHelpOverlay, GameHelpToggleButton } from "../GameHelpOverlay";
import { BaseballProgressDashboard } from "./BaseballProgressDashboard";
import { BaseballWinnerBoard } from "./BaseballWinnerBoard";
import { BaseballHelpExample, BASEBALL_HELP_TEXT } from "./BaseballHelpContent";
import { KickParticipantModal } from "../KickParticipantModal";
import { SafetyBackdrop } from "@/components/SafetyBackdrop";
import type { BaseballGuessRow } from "@/components/baseball/BaseballHistoryTable";
import { startJitteredPolling } from "@/lib/jitteredPolling";

const STATUS_POLL_INTERVAL_MS = 1_000;
const STATUS_POLL_JITTER_MS = 150;

type Participant = { id: string; nickname: string; online: boolean; seatNumber: number | null };
type RunStatus = "LOBBY" | "QUESTION_OPEN" | "FINISHED";
type RoundStatus = "TURN_ACTIVE" | "ROUND_FINISHED" | "GAME_FINISHED";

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

type BaseballStatusResponse = {
  status: RunStatus;
  // MATH_GAME team mode -- when true, teams were pre-confirmed at room
  // creation (createConfirmedGroups) and the presenter needs the same
  // PIN-management screen GROUP/TEAM already use, not the plain
  // nickname-list LOBBY every individual-mode MATH_GAME room gets.
  isTeamMode: boolean;
  settings: { digitCount: number; roundCount: number; timeLimitSeconds: number };
  participants: Participant[];
  currentRoundIndex: number;
  roundStatus: RoundStatus;
  currentTurnNickname: string | null;
  turnExpiresAt: string | null;
  guessHistory: BaseballGuessRow[];
  roundResults: { roundIndex: number; winnerNickname: string | null }[];
  revealedAnswer: string | null;
  standings: { nickname: string; roundWins: number; rank: number }[];
  finalStandings?: { nickname: string; roundWins: number; rank: number }[];
  teamScores?: {
    groupId: string;
    name: string;
    averageScore: number;
    members: { nickname: string; totalPoints: number }[];
  }[];
};

export function BaseballLobbyClient({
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
  const [data, setData] = useState<BaseballStatusResponse | null>(null);
  const [groupsData, setGroupsData] = useState<GroupsResponse | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [kickTarget, setKickTarget] = useState<Participant | null>(null);
  const [kickSubmitting, setKickSubmitting] = useState(false);
  const pollRef = useRef<() => Promise<void>>(async () => {});
  const pollGroupsRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    let cancelled = false;

    async function poll() {
      try {
        const res = await fetch(`/api/admin/rooms/${roomId}/baseball/status`);
        if (!res.ok) return;
        const json = (await res.json()) as BaseballStatusResponse;
        if (!cancelled) {
          // Batched with this poll's own setData so a presenter button
          // (게임 시작/강제 패스/최종 순위 보기) never briefly repaints as
          // clickable before the server state it caused has actually
          // arrived -- see participant clients' identical pattern.
          setData(json);
          setSubmitting(false);
        }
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

  // Same shared /groups endpoint GROUP/SOLO/TEAM use for PIN management
  // -- only polled while this is a team-mode room still in LOBBY (see
  // LobbyClient.tsx's identical pattern for GROUP/SOLO).
  useEffect(() => {
    if (!data?.isTeamMode || data.status !== "LOBBY") return;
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
  }, [roomId, data?.isTeamMode, data?.status]);

  async function callAction(path: string) {
    setSubmitting(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/admin/rooms/${roomId}/${path}`, { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        setActionError(json.error ?? "요청에 실패했습니다");
        setSubmitting(false);
        return;
      }
      await pollRef.current();
    } catch {
      setActionError("네트워크 오류가 발생했습니다");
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
  } else if (data.status === "LOBBY" && showHelp) {
    content = (
      <GameHelpOverlay
        title="야구게임"
        exampleNode={<BaseballHelpExample />}
        howToSolveText={BASEBALL_HELP_TEXT}
        onClose={() => setShowHelp(false)}
      />
    );
  } else if (data.status === "LOBBY" && data.isTeamMode) {
    // Team mode: teams were pre-confirmed at room creation (no member
    // drafting/review step), so this is mostly a PIN-announcement
    // screen -- same component GROUP/SOLO/TEAM already use for it
    // (R: 참가자 출제전의 팀전하고 동일한 대기방이 만들어져야지).
    content = (
      <div className="flex min-h-screen flex-col px-6 py-8">
        {actionError && (
          <p className="mb-4 text-center text-sm text-red-600">{actionError}</p>
        )}

        {/* QR+title left, big "참가자 N명" right -- same position/size as
            the individual-mode branch below (R: 참가자출제전도 참가자 현재
            몇명 들어왔는지 크게 보여줬으면 좋겠어, QR코드 오른쪽에 동일한
            위치와 크기로). The group-card roster (with its own "게임
            시작" button) stays below, full-width. */}
        <div className="mb-6 grid grid-cols-1 gap-8 lg:grid-cols-2">
          <div className="flex flex-col items-center justify-center gap-4">
            <div className="flex items-center gap-3">
              <p className="text-lg text-zinc-500">{quizTitle}</p>
              <GameHelpToggleButton open={false} onToggle={() => setShowHelp(true)} />
            </div>
            <JoinQr joinUrl={joinUrl} />
          </div>

          <div className="flex flex-col items-center justify-center gap-4">
            <h2 className="text-2xl font-semibold text-zinc-900 sm:text-3xl">
              참가자 {data.participants.length}명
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
            <GameHelpToggleButton open={false} onToggle={() => setShowHelp(true)} />
          </div>

          <div className="flex flex-col items-center justify-center gap-4">
            <h2 className="text-2xl font-semibold text-zinc-900 sm:text-3xl">
              참가자 {data.participants.length}명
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
            disabled={data.participants.length === 0 || submitting}
            onClick={() => callAction("start")}
            className="rounded-md bg-zinc-900 px-10 py-4 text-xl font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-50"
          >
            게임 시작
          </button>
          {data.participants.length === 0 && (
            <p className="text-sm text-zinc-400">
              참가자가 입장해야 시작할 수 있습니다.
            </p>
          )}
        </div>
      </div>
    );
  } else if (data.status === "QUESTION_OPEN") {
    content = (
      <div className="flex min-h-screen flex-col items-center pt-12">
        {actionError && (
          <p className="mb-4 w-full text-center text-sm text-red-600">{actionError}</p>
        )}
        <BaseballProgressDashboard
          currentRoundIndex={data.currentRoundIndex}
          roundCount={data.settings.roundCount}
          timeLimitSeconds={data.settings.timeLimitSeconds}
          currentTurnNickname={data.currentTurnNickname}
          roundStatus={data.roundStatus}
          turnExpiresAt={data.turnExpiresAt}
          guessHistory={data.guessHistory}
          roundResults={data.roundResults}
          revealedAnswer={data.revealedAnswer}
          standings={data.standings}
          participantCount={data.participants.length}
          onForcePass={() => callAction("baseball/force-pass")}
          onForceFinishRound={() => callAction("baseball/force-finish-round")}
          onForceNextRound={() => callAction("baseball/force-next-round")}
          submitting={submitting}
        />
      </div>
    );
  } else {
    content = (
      <div className="flex min-h-screen flex-col items-center justify-center px-4 py-8">
        <h2 className="mb-6 text-3xl font-semibold text-zinc-900 sm:text-4xl">
          게임이 종료되었습니다
        </h2>
        <BaseballWinnerBoard standings={data.finalStandings ?? []} teamScores={data.teamScores} />
        <GameEndActions quizId={quizId} />
      </div>
    );
  }

  return (
    <div className="relative min-h-screen overflow-hidden">
      <SafetyBackdrop />
      <div className="relative">{content}</div>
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
