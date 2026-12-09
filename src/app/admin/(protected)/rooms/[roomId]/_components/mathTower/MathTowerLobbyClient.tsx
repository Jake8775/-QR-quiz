"use client";

import { useEffect, useRef, useState } from "react";
import { JoinQr } from "../JoinQr";
import { GameEndActions } from "../GameEndActions";
import { GroupModeLobbyDashboard } from "../GroupModeLobbyDashboard";
import { GameHelpOverlay, GameHelpToggleButton } from "../GameHelpOverlay";
import { MathTowerProgressDashboard } from "./MathTowerProgressDashboard";
import { MathTowerWinnerBoard } from "./MathTowerWinnerBoard";
import { MathTowerTeamWinnerBoard } from "./MathTowerTeamWinnerBoard";
import { MathTowerHelpExample, MATH_TOWER_HELP_TEXT } from "./MathTowerHelpContent";
import { KickParticipantModal } from "../KickParticipantModal";
import { SafetyBackdrop } from "@/components/SafetyBackdrop";
import type { MathTowerAttemptRow } from "@/components/mathTower/MathTowerHistoryTable";
import { startJitteredPolling } from "@/lib/jitteredPolling";

const STATUS_POLL_INTERVAL_MS = 1_000;
const STATUS_POLL_JITTER_MS = 150;

type Participant = { id: string; nickname: string; online: boolean };
type RunStatus = "LOBBY" | "QUESTION_OPEN" | "FINISHED";
type RoundStatus = "OPEN" | "ROUND_FINISHED" | "GAME_FINISHED";
type Block = { operator: "+" | "-" | "*" | "/"; number: number };
type MathTowerTeamTotal = { groupId: string; name: string; totalPoints: number; rank: number };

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

type MathTowerStatusResponse = {
  status: RunStatus;
  isTeamMode: boolean;
  settings: {
    roundCount: number;
    timeLimitSeconds: number;
    correctPoints: number;
    wrongPoints: number;
  };
  participants: Participant[];
  currentRoundIndex: number;
  roundStatus: RoundStatus;
  roundOpenedAt: string | null;
  blocks: Block[] | null;
  layerCount: number | null;
  targetNumber: number | null;
  totalAnswerCount: number;
  topProgress: { solvedCount: number; nicknames: string[] };
  allCombos: { displayExpression: string; blockIndexOptions: number[][] }[];
  attemptHistory: MathTowerAttemptRow[];
  standings?: { participantId: string; nickname: string; totalPoints: number; rank: number }[];
  teamTotals?: MathTowerTeamTotal[];
  finalStandings?: { nickname: string; totalPoints: number; rank: number }[];
  finalTeamTotals?: MathTowerTeamTotal[];
};

export function MathTowerLobbyClient({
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
  const [data, setData] = useState<MathTowerStatusResponse | null>(null);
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
        const res = await fetch(`/api/admin/rooms/${roomId}/math-tower/status`);
        if (!res.ok) return;
        const json = (await res.json()) as MathTowerStatusResponse;
        if (!cancelled) {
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
        title="수식의탑"
        exampleNode={<MathTowerHelpExample />}
        howToSolveText={MATH_TOWER_HELP_TEXT}
        onClose={() => setShowHelp(false)}
      />
    );
  } else if (data.status === "LOBBY" && data.isTeamMode) {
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
        <MathTowerProgressDashboard
          currentRoundIndex={data.currentRoundIndex}
          roundCount={data.settings.roundCount}
          roundStatus={data.roundStatus}
          roundOpenedAt={data.roundOpenedAt}
          timeLimitSeconds={data.settings.timeLimitSeconds}
          blocks={data.blocks}
          layerCount={data.layerCount}
          targetNumber={data.targetNumber}
          totalAnswerCount={data.totalAnswerCount}
          topProgress={data.topProgress}
          allCombos={data.allCombos}
          attemptHistory={data.attemptHistory}
          isTeamMode={data.isTeamMode}
          standings={data.standings}
          teamTotals={data.teamTotals}
          onForceNextRound={() => callAction("math-tower/force-next-round")}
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
        {data.isTeamMode ? (
          <MathTowerTeamWinnerBoard teamTotals={data.finalTeamTotals ?? []} />
        ) : (
          <MathTowerWinnerBoard standings={data.finalStandings ?? []} />
        )}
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
