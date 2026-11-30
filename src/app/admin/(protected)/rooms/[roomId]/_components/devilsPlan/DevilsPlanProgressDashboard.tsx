"use client";

import { useState } from "react";
import { DevilsPlanHistoryTable, type DevilsPlanAttemptRow } from "@/components/devilsPlan/DevilsPlanHistoryTable";
import { DevilsPlanLiveGrid } from "./DevilsPlanLiveGrid";

type Term = { operator: "+" | "-" | "*" | "/"; number: number };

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
  attemptHistory,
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
  revealedCombos: { cellIndexOptions: number[][] }[];
  attemptHistory: DevilsPlanAttemptRow[];
  onForceNextRound: () => void;
  submitting: boolean;
}) {
  const [confirmingSkip, setConfirmingSkip] = useState(false);

  if (!terms || targetNumber === null) {
    return <p className="text-sm text-zinc-400">불러오는 중...</p>;
  }

  const revealedCellSets = revealedCombos.flatMap((c) => c.cellIndexOptions);

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col items-center gap-6 px-4">
      <p className="text-lg text-zinc-500">
        라운드 {currentRoundIndex + 1} / {roundCount}
      </p>

      <p className="text-3xl font-bold text-zinc-900">목표: {targetNumber}</p>
      <p className="text-sm text-zinc-500">
        정답 {totalAnswerCount}개 중 {totalAnswerCount - remainingAnswerCount}개 발견
      </p>

      <div className="w-full max-w-sm">
        <DevilsPlanLiveGrid terms={terms} revealedCellSets={revealedCellSets} />
      </div>

      <p className="text-xl font-semibold text-zinc-900">
        {roundStatus === "CLAIMED" ? `${holderNickname} 님 시도 중` : "시도 대기 중"}
      </p>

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

      <div className="w-full max-w-lg">
        <p className="mb-2 text-sm font-medium text-zinc-500">시도 기록</p>
        <DevilsPlanHistoryTable rows={attemptHistory} />
      </div>
    </div>
  );
}
