"use client";

import { useState } from "react";
import { MathTowerBlockList } from "./MathTowerBlockList";

type Block = { operator: "+" | "-" | "*" | "/"; number: number };
type RoundStatus = "OPEN" | "ROUND_FINISHED" | "GAME_FINISHED";

// Drastically simpler than DevilsPlanAttemptBanner -- there is no
// "정답시도?" claim step at all (R: 락 없는 동시제출형). The block list is
// always clickable whenever the round is OPEN, for everyone
// simultaneously; submitting resets the selection immediately
// (devils-plan reset only once a new claim was granted, since claiming
// was the natural reset point -- here "submitted" itself is that
// point).
export function MathTowerAttemptBanner({
  roundStatus,
  layerCount,
  blocks,
  onSubmit,
  submitting,
  error,
}: {
  roundStatus: RoundStatus;
  layerCount: number;
  blocks: Block[];
  onSubmit: (blockIndices: number[]) => Promise<void>;
  submitting: boolean;
  error: string | null;
}) {
  const [selectedBlocks, setSelectedBlocks] = useState<number[]>([]);

  const canInteract = roundStatus === "OPEN" && !submitting;

  function handleBlockClick(index: number) {
    if (!canInteract) return;
    setSelectedBlocks((prev) => {
      if (prev.includes(index)) {
        return prev.slice(0, prev.indexOf(index));
      }
      if (prev.length >= layerCount) return prev;
      return [...prev, index];
    });
  }

  async function handleSubmit() {
    if (selectedBlocks.length !== layerCount) return;
    await onSubmit(selectedBlocks);
    setSelectedBlocks([]);
  }

  const canSubmit = canInteract && selectedBlocks.length === layerCount;
  const listDisabled = !canInteract;

  return (
    <div className="flex flex-col items-center gap-4">
      <MathTowerBlockList
        blocks={blocks}
        selectedBlocks={selectedBlocks}
        onBlockClick={handleBlockClick}
        disabled={listDisabled}
      />

      <div className="flex w-full flex-col items-center gap-2">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setSelectedBlocks([])}
            disabled={selectedBlocks.length === 0 || submitting}
            className="rounded-md border border-zinc-300 px-4 py-2 text-sm text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-50"
          >
            선택 취소
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!canSubmit}
            className="rounded-md bg-zinc-900 px-6 py-2 text-sm font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-50"
          >
            제출하기
          </button>
        </div>
      </div>

      {error && <p className="text-center text-sm text-red-600">{error}</p>}
    </div>
  );
}
