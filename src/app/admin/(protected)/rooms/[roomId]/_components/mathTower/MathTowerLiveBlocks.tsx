"use client";

import { displayOperator } from "@/lib/mathTowerGame/format";

type Block = { operator: "+" | "-" | "*" | "/"; number: number };

// Read-only block-pool view -- unlike devils-plan's fixed 3x3
// DevilsPlanLiveGrid, this is a variable-length pool (2*layerCount+2
// blocks) laid out as a wrapping grid instead of a fixed 3-column
// square. Mid-round every index set stays empty (callers only compute
// them once ROUND_FINISHED) and every block renders in its plain
// default style until then.
//
// Two different callers, two different color schemes:
// - Presenter's shared screen (MathTowerProgressDashboard): passes only
//   usedBlockIndices (single blue highlight, no solved/unsolved split)
//   -- math-tower's combos are never consumed, so "맞힌 것" differs per
//   participant/team, and a shared solved/unsolved split here would be
//   misleading (R: 참가자마다 맞추고 못맞춘게 다르니까 그냥 정답은 전부
//   파란색으로).
// - Participant's own screen (MathTowerParticipantClient, 본인 기준):
//   passes solvedBlockIndices/unsolvedBlockIndices instead, green vs
//   blue, since "내가 맞춘 것" IS well-defined for a single viewer (R:
//   참가자 화면에서는 내가 맞췄던/못맞춘 정답 색상 구분, 초록/파란 -- 배경이
//   어두워 검정보다 파란색이 잘 보임). solved wins on overlap, same
//   precedence as DevilsPlanLiveGrid.
export function MathTowerLiveBlocks({
  blocks,
  usedBlockIndices = [],
  solvedBlockIndices = [],
  unsolvedBlockIndices = [],
}: {
  blocks: Block[];
  usedBlockIndices?: number[];
  solvedBlockIndices?: number[];
  unsolvedBlockIndices?: number[];
}) {
  const usedSet = new Set(usedBlockIndices);
  const solvedSet = new Set(solvedBlockIndices);
  const unsolvedSet = new Set(unsolvedBlockIndices);

  return (
    <div className="mx-auto grid w-full max-w-sm grid-cols-4 gap-2">
      {blocks.map((block, index) => {
        const isSolved = solvedSet.has(index);
        const isUnsolved = !isSolved && unsolvedSet.has(index);
        const isUsed = !isSolved && !isUnsolved && usedSet.has(index);
        return (
          <div
            key={index}
            className={`flex aspect-square w-full items-center justify-center rounded-lg border-2 text-xl font-bold ${
              isSolved
                ? "border-green-400 bg-green-50 text-zinc-700"
                : isUnsolved || isUsed
                  ? "border-blue-300 bg-blue-50 text-blue-700"
                  : "border-zinc-300 bg-white text-zinc-900"
            }`}
          >
            <span className="text-zinc-500">{displayOperator(block.operator)}</span>
            {block.number}
          </div>
        );
      })}
    </div>
  );
}
