"use client";

import { displayOperator } from "@/lib/mathTowerGame/format";

type Block = { operator: "+" | "-" | "*" | "/"; number: number };

// The "탑" (tower) visual the game's name promises -- a vertical stack
// of layerCount slots, top-to-bottom (top = first-selected block, same
// order the server's buildExpression reads). Used two ways:
// - Participant's selection UI (interactive=true, filledBlocks tracks
//   the live selection): tapping a filled slot truncates back to it,
//   same as tapping that block in the candidate pool.
// - Presenter's decorative round header (interactive=false, no
//   filledBlocks): always empty, just communicates "this round stacks
//   N layers" without leaking anything (nobody's live selection is
//   shown on the shared presenter screen -- see R: 진행자 화면은
//   참가자들이 같이 보는 화면).
export function MathTowerLayerStack({
  layerCount,
  filledBlocks,
  onSlotClick,
  interactive = false,
}: {
  layerCount: number;
  filledBlocks?: (Block | undefined)[];
  onSlotClick?: (index: number) => void;
  interactive?: boolean;
}) {
  return (
    <div className="flex flex-col items-center gap-1.5">
      {Array.from({ length: layerCount }, (_, i) => {
        const block = filledBlocks?.[i];
        const filled = !!block;
        return (
          <button
            key={i}
            type="button"
            onClick={() => {
              if (interactive && filled) onSlotClick?.(i);
            }}
            disabled={!interactive || !filled}
            className={`flex h-11 w-32 items-center justify-center rounded-lg border-2 text-lg font-bold transition-colors ${
              filled
                ? "border-blue-500 bg-blue-50 text-blue-900"
                : "border-dashed border-zinc-300 bg-white text-zinc-300"
            } ${interactive && filled ? "cursor-pointer hover:border-blue-600" : "cursor-default"}`}
          >
            {filled && block ? (
              <span>
                {i !== 0 && <span className="text-zinc-500">{displayOperator(block.operator)}</span>}
                {block.number}
              </span>
            ) : (
              <span className="text-sm">{i + 1}층</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
