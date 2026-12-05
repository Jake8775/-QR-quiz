"use client";

import { displayOperator } from "@/lib/mathTowerGame/format";

type Block = { operator: "+" | "-" | "*" | "/"; number: number };

// Variable-length selectable block pool -- devils-plan's fixed 3x3
// DevilsPlanGrid generalized to a wrapping grid (grid-cols-4) sized for
// 2*layerCount+2 blocks instead of a fixed 9. Click-order badges
// (①②③...) and the "first-selected block drops its own operator" hint
// work identically, just with layerCount instead of a hardcoded 3.
export function MathTowerBlockList({
  blocks,
  selectedBlocks,
  onBlockClick,
  disabled,
}: {
  blocks: Block[];
  selectedBlocks: number[];
  onBlockClick: (index: number) => void;
  disabled: boolean;
}) {
  return (
    <div className="mx-auto grid w-full max-w-sm grid-cols-4 gap-2">
      {blocks.map((block, index) => {
        const selectionOrder = selectedBlocks.indexOf(index);
        const isSelected = selectionOrder !== -1;
        const isFirstSelected = selectionOrder === 0;

        return (
          <button
            key={index}
            type="button"
            onClick={() => onBlockClick(index)}
            disabled={disabled}
            className={`relative flex aspect-square w-full flex-col items-center justify-center rounded-lg border-2 text-xl font-bold transition-colors disabled:cursor-not-allowed ${
              isSelected
                ? "border-blue-500 bg-blue-50 text-blue-900"
                : "border-zinc-300 bg-white text-zinc-900 hover:border-zinc-400 disabled:opacity-60"
            }`}
          >
            {isSelected && (
              <span className="absolute left-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-blue-500 text-xs font-bold text-white">
                {selectionOrder + 1}
              </span>
            )}
            <span>
              {!isFirstSelected && (
                <span className="text-zinc-500">{displayOperator(block.operator)}</span>
              )}
              {block.number}
            </span>
          </button>
        );
      })}
    </div>
  );
}
