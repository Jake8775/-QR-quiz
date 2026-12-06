"use client";

import { displayOperator } from "@/lib/mathTowerGame/format";

type Block = { operator: "+" | "-" | "*" | "/"; number: number };

// Read-only presenter view of the current round's block pool -- unlike
// devils-plan's fixed 3x3 DevilsPlanLiveGrid, this is a variable-length
// pool (2*layerCount+2 blocks) laid out as a wrapping grid instead of a
// fixed 3-column square. Mid-round there is still no single global
// "revealed" block to highlight (R: 정답조합은 소진되지 않고 참가자/팀별로
// 독립적으로 맞힐 수 있어야 한다), so solvedBlockIndices/
// unsolvedBlockIndices both stay empty (the caller only computes them
// once ROUND_FINISHED) and every block renders in its plain default
// style until then.
//
// Once the round ends, a block can land in both sets (the same block
// may be part of a solved combo and a different, still-unsolved combo)
// -- solved wins in that overlap, same precedence as
// DevilsPlanLiveGrid's cell highlighting (R: 맞힌 것 우선 표시).
export function MathTowerLiveBlocks({
  blocks,
  solvedBlockIndices = [],
  unsolvedBlockIndices = [],
}: {
  blocks: Block[];
  solvedBlockIndices?: number[];
  unsolvedBlockIndices?: number[];
}) {
  const solvedSet = new Set(solvedBlockIndices);
  const unsolvedSet = new Set(unsolvedBlockIndices);

  return (
    <div className="mx-auto grid w-full max-w-sm grid-cols-4 gap-2">
      {blocks.map((block, index) => {
        const isSolved = solvedSet.has(index);
        const isUnsolved = !isSolved && unsolvedSet.has(index);
        return (
          <div
            key={index}
            className={`flex aspect-square w-full items-center justify-center rounded-lg border-2 text-xl font-bold ${
              isSolved
                ? "border-green-400 bg-green-50 text-zinc-700"
                : isUnsolved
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
