"use client";

import { useState } from "react";
import { ProjectionGrid } from "@/components/cubeGame/ProjectionGrid";
import { CubeHistoryTable, type CubeAttemptRow } from "@/components/cubeGame/CubeHistoryTable";

type CubeMode = "MAX" | "MIN";

// Progenitor pattern: DevilsPlanProgressDashboard. The presenter's live
// progress screen is laid out in 2 columns (진행자는 항상 2열이 보기
// 좋음) so the uncovered projection shapes sit on the left while the
// right column -- answer-visibility notice, leaderboard, history --
// stays readable for participants looking over the presenter's
// shoulder. revealedAnswer is only non-null once the round has ended
// (ROUND_FINISHED) -- unconditionally hidden before that, same as
// math-tower/devils-plan, and never shown to participants regardless
// (R4).
export function CubeProgressDashboard({
  currentRoundIndex,
  roundCount,
  mode,
  holderNickname,
  roundStatus,
  frontView,
  sideView,
  topView,
  attemptHistory,
  standings,
  revealedAnswer,
  onForceNextRound,
  submitting,
}: {
  currentRoundIndex: number;
  roundCount: number;
  mode: CubeMode | null;
  holderNickname: string | null;
  roundStatus: "OPEN" | "CLAIMED" | "ROUND_FINISHED" | "GAME_FINISHED";
  frontView: number[][] | null;
  sideView: number[][] | null;
  topView: number[][] | null;
  attemptHistory: CubeAttemptRow[];
  standings: { participantId: string; nickname: string; totalPoints: number; rank: number }[];
  revealedAnswer: number | null;
  onForceNextRound: () => void;
  submitting: boolean;
}) {
  const [confirmingSkip, setConfirmingSkip] = useState(false);

  if (!frontView || !sideView || !topView) {
    return <p className="text-sm text-zinc-400">불러오는 중...</p>;
  }

  const topStandings = standings.slice(0, 4);
  const isLastRound = currentRoundIndex + 1 >= roundCount;
  // Round is over (answer found, or presenter skipped) but hasn't
  // actually moved to the next round_index yet -- the presenter must
  // click once more (R: 진행자가 버튼 눌러야 다음문제로 넘어가거나 최종순위로
  // 가거나 해야된다), same two-phase pattern as devils-plan.
  const roundOver = roundStatus === "ROUND_FINISHED";

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4">
      <div className="flex flex-col items-center gap-1">
        <p className="text-lg text-zinc-500">
          라운드 {currentRoundIndex + 1} / {roundCount}
        </p>
        <p className="text-2xl font-bold text-zinc-900">
          {mode === "MAX" ? "최대 개수를 찾는 중" : "최소 개수를 찾는 중"}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-x-16 gap-y-8 lg:grid-cols-2">
        <div className="flex flex-col items-center gap-6 rounded-xl border border-zinc-200 bg-white px-6 py-6">
          {/* Explicitly flex-nowrap, with a smaller sizeRem than the
              default (3rem/cell) -- at n=5 (max cube size) the three
              grids plus gaps overflowed this column's width under
              flex-wrap, which silently wrapped "위에서 본 모습" onto its
              own row instead of staying side-by-side with the other two
              (R: 앞,옆,위에서 본 큐브 정보가 하나의 행에 있게 해줘, 간격은
              띄우고). overflow-x-auto is a last-resort safety net, not
              the primary fix -- the smaller size is what actually keeps
              all three on one row at every cube size 2-5. */}
          <div className="flex flex-nowrap justify-center gap-6 overflow-x-auto">
            <ProjectionGrid label="앞에서 본 모습" grid={frontView} sizeRem={2} />
            <ProjectionGrid label="옆에서 본 모습" grid={sideView} sizeRem={2} />
            <ProjectionGrid label="위에서 본 모습" grid={topView} hasHeightAxis={false} sizeRem={2} />
          </div>

          <p className="text-xl font-semibold text-zinc-900">
            {roundStatus === "CLAIMED"
              ? `${holderNickname} 님 시도 중`
              : roundOver
                ? "라운드 종료"
                : "시도 대기 중"}
          </p>
          {revealedAnswer !== null && (
            <p className="text-lg font-bold text-blue-700">정답: {revealedAnswer}개</p>
          )}

          {confirmingSkip ? (
            <div className="flex flex-col items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-4 py-3">
              <p className="text-sm text-amber-800">
                아직 정답을 맞힌 사람이 없습니다. 그래도 넘어갈까요?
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
        </div>

        <div className="flex flex-col gap-4">
          <div>
            <p className="mb-2 text-base font-medium text-zinc-500">현재 순위 (상위 4명)</p>
            {topStandings.length === 0 ? (
              <p className="text-sm text-zinc-400">아직 기록이 없습니다.</p>
            ) : (
              <div className="flex flex-col gap-1.5">
                {topStandings.map((s) => (
                  <div
                    key={s.participantId}
                    className="flex items-center justify-between rounded-md bg-zinc-50 px-3 py-2.5 text-lg"
                  >
                    <span className="w-6 text-zinc-400">{s.rank}</span>
                    <span className="flex-1 truncate font-medium text-zinc-700">{s.nickname}</span>
                    <span className="font-semibold text-zinc-900">{s.totalPoints}점</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <p className="mb-2 text-base font-medium text-zinc-500">시도 기록</p>
            <CubeHistoryTable rows={attemptHistory} large />
          </div>
        </div>
      </div>
    </div>
  );
}
