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

// Presenter-only, desktop-only screen. Unlike DevilsPlanProgressDashboard's
// 320px-fixed left column, this one's left region is widened and split
// into two sub-columns -- one for the round's target/layer-count header
// plus the (always-empty, decorative) tower visual, one for the block
// pool -- since math-tower has two kinds of "candidate content" to show
// side by side (R: 첫번째 컬럼을 2개로 나눠서 하나는 목표층수+탑 모양,
// 다른 하나는 숫자 블록). There is no "~님 시도 중" CLAIMED branch (R: 락
// 없는 동시제출형 -- nobody holds a turn); instead a CountdownTimer is
// shown continuously while the round is OPEN, matching the shared
// round_opened_at deadline every participant also sees.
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
// non-empty and otherwise both are always []. The full-combo reveal is
// shown ONLY in the right column once revealed (R: 좌측/우측 컬럼에
// 중복으로 나오면 안 된다) -- there used to be a second copy in the left
// column, which duplicated the right column's reveal; removed.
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
  allCombos: { displayExpression: string; blockIndexOptions: number[][]; solved: boolean }[];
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
  // allCombos stays [] until ROUND_FINISHED (route-level security
  // posture, unchanged) -- so both of these are always [] mid-round,
  // same as devils-plan's revealedCellSets/unsolvedCellSets (R: 맞힌
  // 정답/못맞힌 정답에 쓰인 블록 구분). A block can land in both lists when
  // it's shared by a solved combo and a different, still-unsolved combo
  // -- MathTowerLiveBlocks resolves that overlap by letting "맞힌 정답"
  // win, same precedence as DevilsPlanLiveGrid.
  const solvedBlockIndices = allCombos.filter((c) => c.solved).flatMap((c) => c.blockIndexOptions.flat());
  const unsolvedBlockIndices = allCombos
    .filter((c) => !c.solved)
    .flatMap((c) => c.blockIndexOptions.flat());
  const deadline = roundOpenedAt
    ? new Date(new Date(roundOpenedAt).getTime() + timeLimitSeconds * 1000).toISOString()
    : null;
  const leaderLabel = isTeamMode ? "현재 1등 팀" : "현재 1등";

  return (
    <div className="mx-auto grid w-full max-w-6xl grid-cols-[560px_1fr] gap-x-16 gap-y-6 px-4">
      <div className="flex flex-col items-center gap-4 border-r border-zinc-200 pr-10">
        <p className="text-lg text-zinc-500">
          라운드 {currentRoundIndex + 1} / {roundCount}
        </p>

        {/* 각 레이블을 자신이 설명하는 콘텐츠의 서브컬럼 안, 바로 위에
            둬서(한 flex 컬럼의 첫 자식으로) 세로 위치가 그 컬럼의 실제
            콘텐츠(탑 모양/블록)와 자동으로 맞춰지도록 한다 -- 이전엔 두
            레이블이 두 서브컬럼 전체를 가로지르는 한 줄에 같이 떠 있어서
            오른쪽 블록 컬럼과 높이가 맞지 않았다 (R: 목표층수 텍스트/탑
            이미지 위치를 우측 블록위치 고려해서 자동맞춤). 목표(타깃넘버)와
            목표층수는 거의 동등한 수준의 정보이므로 같은 텍스트 크기로
            표시 (R: 텍스트 크기도 잘 고려해라). */}
        <div className="grid w-full grid-cols-[180px_1fr] gap-6">
          <div className="flex flex-col items-center gap-2">
            <p className="text-2xl font-bold text-zinc-900">목표층수: {layerCount}층</p>
            {/* Always empty on this shared screen -- no live
                participant selection is ever shown here, only the
                layer count itself as a decorative tower shape (R:
                목표층수를 빈 블록으로 몇 층인지 보여주면 보기 좋다). */}
            <MathTowerLayerStack layerCount={layerCount} />
          </div>
          <div className="flex flex-col items-center gap-2">
            <p className="text-2xl font-bold text-zinc-900">목표: {targetNumber}</p>
            <p className="text-sm font-medium text-zinc-500">후보 블록</p>
            <MathTowerLiveBlocks
              blocks={blocks}
              solvedBlockIndices={solvedBlockIndices}
              unsolvedBlockIndices={unsolvedBlockIndices}
            />
          </div>
        </div>

        {!roundOver && <CountdownTimer expiresAt={deadline} timeLimitSeconds={timeLimitSeconds} />}

        <p className="text-xl font-semibold text-zinc-900">
          {roundOver ? "라운드 종료" : "제출 대기 중"}
        </p>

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
        {roundOver && allCombos.length > 0 && (
          <div>
            <p className="mb-2 text-base font-medium text-zinc-500">전체 정답 조합</p>
            <div className="flex flex-col gap-1.5">
              {/* solved(누군가 맞힌 것)=검은색, 그 외(아무도 못 맞힌 것)=
                  파란색 굵은 글씨 (R: 맞힌 정답은 검은색, 못 맞힌 정답은
                  파란색 굵은 글씨로 구분). */}
              {allCombos.map((combo, i) => (
                <div
                  key={i}
                  className={`rounded-md bg-zinc-50 px-3 py-2.5 text-lg ${
                    combo.solved ? "font-semibold text-zinc-700" : "font-bold text-blue-700"
                  }`}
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
