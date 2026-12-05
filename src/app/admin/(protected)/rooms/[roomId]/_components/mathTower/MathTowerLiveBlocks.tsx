"use client";

import { displayOperator } from "@/lib/mathTowerGame/format";

type Block = { operator: "+" | "-" | "*" | "/"; number: number };

// Read-only presenter view of the current round's block pool -- unlike
// devils-plan's fixed 3x3 DevilsPlanLiveGrid, this is a variable-length
// pool (2*layerCount+2 blocks) laid out as a wrapping grid instead of a
// fixed 3-column square. Math-tower never highlights "already solved"
// blocks the way devils-plan's revealedCellSets did (R: 정답조합은
// 소진되지 않고 참가자/팀별로 독립적으로 맞힐 수 있어야 한다-- there is
// no single global "revealed" state per block to highlight, since
// different participants/teams may have solved different combos).
export function MathTowerLiveBlocks({ blocks }: { blocks: Block[] }) {
  return (
    <div className="mx-auto grid w-full max-w-sm grid-cols-4 gap-2">
      {blocks.map((block, index) => (
        <div
          key={index}
          className="flex aspect-square w-full items-center justify-center rounded-lg border-2 border-zinc-300 bg-white text-xl font-bold text-zinc-900"
        >
          <span className="text-zinc-500">{displayOperator(block.operator)}</span>
          {block.number}
        </div>
      ))}
    </div>
  );
}
