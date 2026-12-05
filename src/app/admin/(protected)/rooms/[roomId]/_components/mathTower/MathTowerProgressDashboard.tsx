"use client";

import { useState } from "react";
import { CountdownTimer } from "@/components/CountdownTimer";
import { formatDisplayExpression } from "@/lib/mathTowerGame/format";
import { MathTowerHistoryTable, type MathTowerAttemptRow } from "@/components/mathTower/MathTowerHistoryTable";
import { MathTowerLiveLeaderboard } from "@/components/mathTower/MathTowerLiveLeaderboard";
import { MathTowerLayerStack } from "@/components/mathTower/MathTowerLayerStack";
import { MathTowerLiveBlocks } from "./MathTowerLiveBlocks";
import { MathTowerTeamLeaderboard } from "./MathTowerTeamLeaderboard";

type Block = { operator: "+" | "-" | "*" | "/"; number: number };
type Standing = { participantId: string; nickname: string; totalPoints: number; rank: number };
type MathTowerTeamTotal = { groupId: string; name: string; totalPoints: number; rank: number };

// Presenter-only, desktop-only screen -- same 320px-fixed + flexible
// 2-column layout as DevilsPlanProgressDashboard. Unlike it, there is no
// "~님 시도 중" CLAIMED branch (R: 락 없는 동시제출형 -- nobody holds a
// turn); instead a CountdownTimer is shown continuously while the round
// is OPEN, matching the shared round_opened_at deadline every
// participant also sees.
//
// Unlike cube/devils-plan's dashboard, there is no "진행자 화면에 정답
// 표시" toggle and no live reveal of allCombos/attemptHistory mid-round
// -- this screen is shared with every participant watching along, and
// math-tower's answer combos are never consumed (R: 참가자/팀별 독립
// 진행), so showing anyone's correct expression before the round ends
// would let everyone just copy it for free points. The caller
// (MathTowerLobbyClient, via the status route) already withholds
// allCombos/attemptHistory until ROUND_FINISHED -- this component just
// renders whatever it's given, so when roundOver is true both are
// non-empty and otherwise both are always [].
export function MathTowerProgressDashboard({
  currentRoundIndex,
  roundCount,
  roundStatus,
  roundOpenedAt,
  timeLimitSeconds,
  blocks,
  layerCount,
  targetNumber,
  totalAnswerCount,
  topProgress,
  allCombos,
  attemptHistory,
  isTeamMode,
  standings,
  teamTotals,
  onForceNextRound,
  submitting,
}: {
  currentRoundIndex: number;
  roundCount: number;
  roundStatus: "OPEN" | "ROUND_FINISHED" | "GAME_FINISHED";
  roundOpenedAt: string | null;
  timeLimitSeconds: number;
  blocks: Block[] | null;
  layerCount: number | null;
  targetNumber: number | null;
  totalAnswerCount: number;
  topProgress: { solvedCount: number; nicknames: string[] };
  allCombos: { displayExpression: string }[];
  attemptHistory: MathTowerAttemptRow[];
  isTeamMode: boolean;
  standings?: Standing[];
  teamTotals?: MathTowerTeamTotal[];
  onForceNextRound: () => void;
  submitting: boolean;
}) {
  const [confirmingSkip, setConfirmingSkip] = useState(false);

  if (!blocks || layerCount === null || targetNumber === null) {
    return <p className="text-sm text-zinc-400">불러오는 중...</p>;
  }

  const isLastRound = currentRoundIndex + 1 >= roundCount;
  const roundOver = roundStatus === "ROUND_FINISHED";
  const deadline = roundOpenedAt
    ? new Date(new Date(roundOpenedAt).getTime() + timeLimitSeconds * 1000).toISOString()
    : null;
  const leaderLabel = isTeamMode ? "현재 1등 팀" : "현재 1등";

  return (
    <div className="mx-auto grid w-full max-w-5xl grid-cols-[320px_1fr] gap-x-16 gap-y-6 px-4">
      <div className="flex flex-col items-center gap-4 border-r border-zinc-200 pr-10">
        <p className="text-lg text-zinc-500">
          라운드 {currentRoundIndex + 1} / {roundCount} — 목표층수 {layerCount}층
        </p>
        <p className="text-3xl font-bold text-zinc-900">목표: {targetNumber}</p>

        {/* Always empty on this shared screen (R: 제안 -- 목표층수를
            빈 블록으로 몇 층인지 보여주면 UI적으로 보기 좋다) -- no live
            participant selection is ever shown here, only the layer
            count itself. */}
        <MathTowerLayerStack layerCount={layerCount} />

        <MathTowerLiveBlocks blocks={blocks} />

        {!roundOver && <CountdownTimer expiresAt={deadline} timeLimitSeconds={timeLimitSeconds} />}

        <p className="text-xl font-semibold text-zinc-900">
          {roundOver ? "라운드 종료" : "제출 대기 중"}
        </p>

        {roundOver && allCombos.length > 0 && (
          <div className="w-full rounded-md border border-blue-200 bg-blue-50 px-4 py-3">
            <p className="mb-1.5 text-sm font-medium text-blue-800">이번 라운드 전체 정답</p>
            <div className="flex flex-col gap-1">
              {allCombos.map((combo, i) => (
                <p key={i} className="text-base font-semibold text-blue-700">
                  {formatDisplayExpression(combo.displayExpression)} = {targetNumber}
                </p>
              ))}
            </div>
          </div>
        )}

        {confirmingSkip ? (
          <div className="flex flex-col items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-4 py-3">
            <p className="text-sm text-amber-800">
              아직 라운드가 끝나지 않았습니다. 그래도 넘어갈까요?
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmingSkip(false)}
                className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm text-zinc-700 hover:bg-zinc-100"
              >
                취소
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmingSkip(false);
                  onForceNextRound();
                }}
                disabled={submitting}
                className="rounded-md bg-amber-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-amber-700 disabled:opacity-50"
              >
                넘어가기
              </button>
            </div>
          </div>
        ) : roundOver ? (
          <button
            type="button"
            onClick={onForceNextRound}
            disabled={submitting}
            className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-50"
          >
            {isLastRound ? "최종 순위 보기" : "다음 라운드로"}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmingSkip(true)}
            disabled={submitting}
            className="rounded-md border border-zinc-300 px-4 py-2 text-sm text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-50"
          >
            다음 문제로
          </button>
        )}

        <div className="w-full">
          <p className="mb-2 text-base font-medium text-zinc-500">
            {isTeamMode ? "실시간 팀 순위 (상위 4팀)" : "실시간 순위 (상위 4명)"}
          </p>
          {isTeamMode ? (
            <MathTowerTeamLeaderboard teamTotals={teamTotals ?? []} large />
          ) : (
            <MathTowerLiveLeaderboard standings={standings ?? []} large />
          )}
        </div>
      </div>

      <div className="flex flex-col gap-4">
        <p className="text-base text-zinc-500">
          정답 {totalAnswerCount}개 중 최고 {topProgress.solvedCount}개 맞춤
          {topProgress.nicknames.length > 0 && (
            <span>
              {" "}
              — {leaderLabel}: {topProgress.nicknames.join(", ")}
            </span>
          )}
        </p>
        {!roundOver && (
          <p className="rounded-md bg-amber-50 px-4 py-3 text-center text-sm font-medium text-amber-700">
            이 게임은 정답이 소진되지 않아, 라운드가 끝나기 전엔 누구의 제출 수식도 보여드리지
            않습니다 — 라운드가 끝나야 전체 정답과 시도 기록이 공개됩니다
          </p>
        )}

        {roundOver && allCombos.length > 0 && (
          <div>
            <p className="mb-2 text-base font-medium text-zinc-500">전체 정답 조합</p>
            <div className="flex flex-col gap-1.5">
              {allCombos.map((combo, i) => (
                <div
                  key={i}
                  className="rounded-md bg-zinc-50 px-3 py-2.5 text-lg font-semibold text-zinc-700"
                >
                  {formatDisplayExpression(combo.displayExpression)} = {targetNumber}
                </div>
              ))}
            </div>
          </div>
        )}

        {roundOver && (
          <div>
            <p className="mb-2 text-base font-medium text-zinc-500">시도 기록</p>
            <MathTowerHistoryTable rows={attemptHistory} large />
          </div>
        )}
      </div>
    </div>
  );
}
