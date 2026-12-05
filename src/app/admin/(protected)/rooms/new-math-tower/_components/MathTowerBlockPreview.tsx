"use client";

import { displayOperator, formatDisplayExpression } from "@/lib/mathTowerGame/format";
import type { GeneratedRound } from "@/lib/mathTowerGame/generateRound";

// Presenter-only preview during room setup, same rationale as
// DevilsPlanGridPreview -- the presenter is a trusted party confirming
// what they're about to lock in, so answers are shown plainly. Unlike
// the fixed 3x3 grid, blocks here are a variable-length pool (2*K+2
// items) shown as a wrapping list rather than a square grid.
export function MathTowerBlockPreview({ round }: { round: GeneratedRound }) {
  return (
    <div className="grid grid-cols-2 gap-6">
      <div>
        <p className="mb-2 text-sm font-medium text-zinc-500">
          후보 블록 {round.blocks.length}개 (목표층수 {round.layerCount}층)
        </p>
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

        <p className="mt-4 text-2xl font-bold text-zinc-900">목표: {round.targetNumber}</p>
      </div>

      <div>
        <p className="mb-1 text-sm font-medium text-zinc-500">
          정답 {round.answerCombinations.length}개
        </p>
        <div className="flex flex-col gap-1">
          {round.answerCombinations.map((combo, i) => (
            <div key={i} className="rounded-md bg-zinc-50 px-3 py-2 text-base text-zinc-700">
              {formatDisplayExpression(combo.displayExpression)} = {round.targetNumber}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
