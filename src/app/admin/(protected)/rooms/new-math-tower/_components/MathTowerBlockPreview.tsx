"use client";

import { displayOperator, formatDisplayExpression } from "@/lib/mathTowerGame/format";
import { MathTowerLayerStack } from "@/components/mathTower/MathTowerLayerStack";
import type { GeneratedRound } from "@/lib/mathTowerGame/generateRound";

// Presenter-only preview during room setup, same rationale as
// DevilsPlanGridPreview -- showAnswers defaults to true but can be
// turned off via the "진행자 화면에 정답 표시" checkbox in
// MathTowerRoomSetupForm's SETTINGS step, purely a client-side render
// decision. Unlike the fixed 3x3 grid, blocks here are a variable-length
// pool (2*K+2 items) shown as a wrapping list rather than a square grid.
// 2 columns on sm+, 1-column stack below that -- also reused inside
// GameHelpOverlay, which a presenter can open on a phone (R: 게임 설명
// 화면이 모바일에서도 눌리지 않게).
//
// Layout/terminology mirrors the LIVE round dashboard
// (MathTowerProgressDashboard) exactly -- "목표층수: N층" above the tower
// shape, "목표: N" above the block pool -- rather than a different
// one-liner, so a presenter who saw this preview recognizes the same
// labels during the real round (R: 실제 라운드에서 동일한 용어를 사용해줘).
export function MathTowerBlockPreview({
  round,
  showAnswers = true,
}: {
  round: GeneratedRound;
  showAnswers?: boolean;
}) {
  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-[180px_1fr] gap-6">
        <div className="flex flex-col items-center gap-2">
          <p className="text-xl font-bold text-zinc-900">목표층수: {round.layerCount}층</p>
          <MathTowerLayerStack layerCount={round.layerCount} />
        </div>
        <div className="flex flex-col gap-2">
          <p className="text-xl font-bold text-zinc-900">목표: {round.targetNumber}</p>
          <p className="text-sm font-medium text-zinc-500">후보 블록 {round.blocks.length}개</p>
          <div className="flex flex-wrap gap-2">
            {round.blocks.map((block, index) => (
              <div
                key={index}
                className="flex h-14 w-14 items-center justify-center rounded-lg border-2 border-zinc-300 bg-white text-lg font-bold text-zinc-900"
              >
                <span className="text-zinc-500">{displayOperator(block.operator)}</span>
                {block.number}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div>
        <p className="mb-2 text-lg font-medium text-zinc-600">
          정답 {round.answerCombinations.length}개
        </p>
        {showAnswers ? (
          <div className="flex flex-col gap-1.5">
            {round.answerCombinations.map((combo, i) => (
              <div key={i} className="rounded-md bg-zinc-50 px-3 py-2 text-lg text-zinc-700">
                {formatDisplayExpression(combo.displayExpression)} = {round.targetNumber}
              </div>
            ))}
          </div>
        ) : (
          <p className="rounded-md bg-zinc-50 px-3 py-2 text-base text-zinc-400">
            정답이 숨겨져 있습니다
          </p>
        )}
      </div>
    </div>
  );
}
