"use client";

import { useState } from "react";
import { formatDisplayExpression } from "@/lib/devilsPlan/format";
import { DevilsPlanHistoryTable, type DevilsPlanAttemptRow } from "@/components/devilsPlan/DevilsPlanHistoryTable";
import { DevilsPlanLiveLeaderboard } from "@/components/devilsPlan/DevilsPlanLiveLeaderboard";
import { DevilsPlanRevealedAnswersList } from "@/components/devilsPlan/DevilsPlanRevealedAnswersList";
import { DevilsPlanLiveGrid } from "./DevilsPlanLiveGrid";

type Term = { operator: "+" | "-" | "*" | "/"; number: number };
type Standing = { participantId: string; nickname: string; totalPoints: number; rank: number };

// Presenter-only, desktop-only screen -- always 2 columns (320px fixed
// grid column + flexible right column), no responsive 1-column
// fallback, so the grid stays readable while the right column stacks
// progress/leaderboard/history vertically.
export function DevilsPlanProgressDashboard({
  currentRoundIndex,
  roundCount,
  holderNickname,
  roundStatus,
  terms,
  targetNumber,
  totalAnswerCount,
  remainingAnswerCount,
  revealedCombos,
  unsolvedCombos,
  attemptHistory,
  standings,
  onForceNextRound,
  submitting,
}: {
  currentRoundIndex: number;
  roundCount: number;
  holderNickname: string | null;
  roundStatus: "OPEN" | "CLAIMED" | "ROUND_FINISHED" | "GAME_FINISHED";
  terms: Term[] | null;
  targetNumber: number | null;
  totalAnswerCount: number;
  remainingAnswerCount: number;
  revealedCombos: {
    displayExpression: string;
    cellIndexOptions: number[][];
    foundByNickname: string | null;
  }[];
  unsolvedCombos: { displayExpression: string; cellIndexOptions: number[][] }[];
  attemptHistory: DevilsPlanAttemptRow[];
  standings: Standing[];
  onForceNextRound: () => void;
  submitting: boolean;
}) {
  const [confirmingSkip, setConfirmingSkip] = useState(false);

  if (!terms || targetNumber === null) {
    return <p className="text-sm text-zinc-400">불러오는 중...</p>;
  }

  const revealedCellSets = revealedCombos.flatMap((c) => c.cellIndexOptions);
  // unsolvedCombos stays [] until ROUND_FINISHED (route-level security
  // posture, unchanged) -- so this is always [] mid-round and only
  // non-empty once the grid is safe to annotate (R: 못 맞힌 정답도 3x3에
  // 표시). A cell can appear in both sets when it's shared by a solved
  // combo and a different, still-unsolved combo -- DevilsPlanLiveGrid
  // resolves that overlap by letting "맞힌 정답" (green) win.
  const unsolvedCellSets = unsolvedCombos.flatMap((c) => c.cellIndexOptions);
  const isLastRound = currentRoundIndex + 1 >= roundCount;
  // Round is over (naturally or by a presenter skip) but hasn't
  // actually moved to the next round_index yet -- the presenter must
  // click once more (R: 진행자가 버튼 눌러야 다음문제로 넘어가거나 최종순위로
  // 가거나 해야된다) after seeing which combos went unsolved.
  const roundOver = roundStatus === "ROUND_FINISHED";

  return (
    <div className="mx-auto grid w-full max-w-5xl grid-cols-[320px_1fr] gap-x-16 gap-y-6 px-4">
      <div className="flex flex-col items-center gap-4 border-r border-zinc-200 pr-10">
        <p className="text-lg text-zinc-500">
          라운드 {currentRoundIndex + 1} / {roundCount}
        </p>
        <p className="text-3xl font-bold text-zinc-900">목표: {targetNumber}</p>

        <DevilsPlanLiveGrid
          terms={terms}
          revealedCellSets={revealedCellSets}
          unsolvedCellSets={unsolvedCellSets}
        />

        <p className="text-xl font-semibold text-zinc-900">
          {roundStatus === "CLAIMED"
            ? `${holderNickname} 님 시도 중`
            : roundOver
              ? "라운드 종료"
              : "시도 대기 중"}
        </p>

        {unsolvedCombos.length > 0 && (
          <div className="w-full rounded-md border border-blue-200 bg-blue-50 px-4 py-3">
            <p className="mb-1.5 text-sm font-medium text-blue-800">
              {roundOver ? "참가자들이 못 맞힌 정답" : "아직 못 맞힌 정답"}
            </p>
            <div className="flex flex-col gap-1">
              {unsolvedCombos.map((combo, i) => (
                <p key={i} className="text-base font-bold text-blue-700">
                  {formatDisplayExpression(combo.displayExpression)} = {targetNumber}
                </p>
              ))}
            </div>
          </div>
        )}

        {confirmingSkip ? (
          <div className="flex flex-col items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-4 py-3">
            <p className="text-sm text-amber-800">
              아직 못 찾은 정답이 {remainingAnswerCount}개 남았습니다. 그래도 넘어갈까요?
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
            onClick={() => {
              if (remainingAnswerCount > 0) {
                setConfirmingSkip(true);
              } else {
                onForceNextRound();
              }
            }}
            disabled={submitting}
            className="rounded-md border border-zinc-300 px-4 py-2 text-sm text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-50"
          >
            다음 문제로
          </button>
        )}

        {/* Moved below the grid (was previously the first thing in the
            right column) so the right column has more room for "맞힌
            정답" before it overflows the screen (R: 맞힌정답이 많으면
            진행자 화면을 넘어감 -- 실시간 순위를 3x3 아래로 옮기자). */}
        <div className="w-full">
          <p className="mb-2 text-base font-medium text-zinc-500">실시간 순위 (상위 4명)</p>
          <DevilsPlanLiveLeaderboard standings={standings} large />
        </div>
      </div>

      <div className="flex flex-col gap-4">
        <p className="text-base text-zinc-500">
          정답 {totalAnswerCount}개 중 {totalAnswerCount - remainingAnswerCount}개 발견
        </p>
        <div>
          <p className="mb-2 text-base font-medium text-zinc-500">맞힌 정답</p>
          <DevilsPlanRevealedAnswersList
            targetNumber={targetNumber}
            revealedCombos={revealedCombos}
            large
          />
        </div>

        <div>
          <p className="mb-2 text-base font-medium text-zinc-500">시도 기록</p>
          <DevilsPlanHistoryTable rows={attemptHistory} large />
        </div>
      </div>
    </div>
  );
}
