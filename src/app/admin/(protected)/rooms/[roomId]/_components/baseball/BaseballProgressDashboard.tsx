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
  revealedAnswer,
  standings,
  participantCount,
  onForcePass,
  onForceFinishRound,
  onForceNextRound,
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
  revealedAnswer: string | null;
  standings: { nickname: string; roundWins: number; rank: number }[];
  participantCount: number;
  onForcePass: () => void;
  onForceFinishRound: () => void;
  onForceNextRound: () => void;
  submitting: boolean;
}) {
  const [remaining, setRemaining] = useState<number | null>(() =>
    turnExpiresAt ? computeRemaining(turnExpiresAt) : null,
  );
  const [confirmingFinish, setConfirmingFinish] = useState(false);

  useEffect(() => {
    if (!turnExpiresAt) return;
    const interval = setInterval(() => setRemaining(computeRemaining(turnExpiresAt)), 200);
    return () => clearInterval(interval);
  }, [turnExpiresAt]);

  const roundWins = roundResults.filter((r) => r.winnerNickname).length;
  const ratio =
    remaining !== null ? Math.max(0, Math.min(1, remaining / timeLimitSeconds)) : 1;
  const isLastRound = currentRoundIndex + 1 >= roundCount;
  const currentRoundWinner = roundResults.find(
    (r) => r.roundIndex === currentRoundIndex,
  )?.winnerNickname;
  const topStandings = standings.slice(0, 4);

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
          <>
            <p className="text-2xl font-semibold text-zinc-900">
              {isLastRound ? "마지막 라운드 종료" : `${currentRoundIndex + 1}라운드 종료`}
            </p>
            {currentRoundWinner && (
              <p className="text-lg text-zinc-600">🏆 {currentRoundWinner}님 승리</p>
            )}
            {revealedAnswer && (
              <p className="text-lg font-bold text-blue-700">정답: {revealedAnswer}</p>
            )}
          </>
        ) : (
          <p className="text-2xl font-semibold text-zinc-900">
            {currentTurnNickname ?? "대기 중"} 님 차례
          </p>
        )}
      </div>

      {roundStatus === "ROUND_FINISHED" ? (
        <button
          type="button"
          onClick={onForceNextRound}
          disabled={submitting}
          className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-50"
        >
          {isLastRound ? "최종 순위 보기" : "다음 라운드로"}
        </button>
      ) : confirmingFinish ? (
        <div className="flex flex-col items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-4 py-3">
          <p className="text-sm text-amber-800">
            아직 아무도 정답을 맞히지 못했습니다. 라운드를 종료하고 정답을 공개할까요?
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setConfirmingFinish(false)}
              className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm text-zinc-700 hover:bg-zinc-100"
            >
              취소
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmingFinish(false);
                onForceFinishRound();
              }}
              disabled={submitting}
              className="rounded-md bg-amber-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-amber-700 disabled:opacity-50"
            >
              종료하고 정답 공개
            </button>
          </div>
        </div>
      ) : (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onForcePass}
            disabled={submitting || participantCount === 0}
            className="rounded-md border border-zinc-300 px-4 py-2 text-sm text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-50"
          >
            현재 차례 강제 패스
          </button>
          <button
            type="button"
            onClick={() => setConfirmingFinish(true)}
            disabled={submitting}
            className="rounded-md border border-zinc-300 px-4 py-2 text-sm text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-50"
          >
            라운드 강제종료
          </button>
        </div>
      )}

      <div className="mt-2 w-full max-w-3xl">
        <p className="mb-2 text-base font-medium text-zinc-500">현재 순위 (상위 4명)</p>
        {topStandings.length === 0 ? (
          <p className="text-sm text-zinc-400">아직 기록이 없습니다.</p>
        ) : (
          <div className="flex flex-col gap-1.5">
            {topStandings.map((s) => (
              <div
                key={s.nickname}
                className="flex items-center justify-between rounded-md bg-zinc-50 px-3 py-2.5 text-lg"
              >
                <span className="w-6 text-zinc-400">{s.rank}</span>
                <span className="flex-1 truncate font-medium text-zinc-700">{s.nickname}</span>
                <span className="font-semibold text-zinc-900">{s.roundWins}승</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="w-full max-w-3xl">
        <p className="mb-2 text-base font-medium text-zinc-500">시도 기록</p>
        <BaseballHistoryTable rows={guessHistory} allowMultiColumn />
      </div>
    </div>
  );
}
