"use client";

import { useEffect, useState } from "react";
import { BaseballHistoryTable, type BaseballGuessRow } from "@/components/baseball/BaseballHistoryTable";

function computeRemaining(expiresAt: string): number {
  return Math.max(0, (new Date(expiresAt).getTime() - Date.now()) / 1000);
}

// ratio 1 (time just claimed) -> blue, ratio 0 (time's up) -> red. Same
// formula as QuestionDashboard's gaugeColor.
function gaugeColor(ratio: number): string {
  const hue = Math.max(0, Math.min(210, ratio * 210));
  return `hsl(${hue}, 85%, 50%)`;
}

export function BaseballProgressDashboard({
  currentRoundIndex,
  roundCount,
  timeLimitSeconds,
  currentTurnNickname,
  roundStatus,
  turnExpiresAt,
  guessHistory,
  roundResults,
  participantCount,
  onForcePass,
  onFinishGame,
  submitting,
}: {
  currentRoundIndex: number;
  roundCount: number;
  timeLimitSeconds: number;
  currentTurnNickname: string | null;
  roundStatus: "TURN_ACTIVE" | "ROUND_FINISHED" | "GAME_FINISHED";
  turnExpiresAt: string | null;
  guessHistory: BaseballGuessRow[];
  roundResults: { roundIndex: number; winnerNickname: string | null }[];
  participantCount: number;
  onForcePass: () => void;
  onFinishGame: () => void;
  submitting: boolean;
}) {
  const [remaining, setRemaining] = useState<number | null>(() =>
    turnExpiresAt ? computeRemaining(turnExpiresAt) : null,
  );

  useEffect(() => {
    if (!turnExpiresAt) return;
    const interval = setInterval(() => setRemaining(computeRemaining(turnExpiresAt)), 200);
    return () => clearInterval(interval);
  }, [turnExpiresAt]);

  const roundWins = roundResults.filter((r) => r.winnerNickname).length;
  const ratio =
    remaining !== null ? Math.max(0, Math.min(1, remaining / timeLimitSeconds)) : 1;

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col items-center gap-4 px-4">
      <p className="text-lg text-zinc-500">
        라운드 {currentRoundIndex + 1} / {roundCount} (완료 {roundWins})
      </p>

      <div className="flex flex-col items-center gap-1">
        {roundStatus === "TURN_ACTIVE" ? (
          <>
            <p className="text-2xl font-semibold text-zinc-900">
              {currentTurnNickname} 님 시도 중
            </p>
            <p
              className="text-5xl font-bold tabular-nums"
              style={{ color: gaugeColor(ratio) }}
            >
              {remaining !== null ? Math.ceil(remaining) : "-"}
              <span className="ml-1 text-xl">초</span>
            </p>
          </>
        ) : roundStatus === "ROUND_FINISHED" ? (
          <p className="text-2xl font-semibold text-zinc-900">마지막 라운드 종료</p>
        ) : (
          <p className="text-2xl font-semibold text-zinc-900">
            {currentTurnNickname ?? "대기 중"} 님 차례
          </p>
        )}
      </div>

      {roundStatus === "ROUND_FINISHED" ? (
        <button
          type="button"
          onClick={onFinishGame}
          disabled={submitting}
          className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-50"
        >
          최종 순위 보기
        </button>
      ) : (
        <button
          type="button"
          onClick={onForcePass}
          disabled={submitting || participantCount === 0}
          className="rounded-md border border-zinc-300 px-4 py-2 text-sm text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-50"
        >
          현재 차례 강제 패스
        </button>
      )}

      <div className="mt-2 w-full max-w-3xl">
        <p className="mb-2 text-base font-medium text-zinc-500">시도 기록</p>
        <BaseballHistoryTable rows={guessHistory} allowMultiColumn />
      </div>
    </div>
  );
}
