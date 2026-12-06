"use client";

import { useState } from "react";
import { buildLiveExpression } from "@/lib/mathTowerGame/format";
import { MathTowerLayerStack } from "@/components/mathTower/MathTowerLayerStack";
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
//
// Shows the game's own name literally -- a vertical MathTowerLayerStack
// fills top-to-bottom as blocks are picked (tapping a filled layer
// truncates back to it, same semantics as tapping that block in the
// pool below), alongside a live horizontal expression string so
// calculation order stays unambiguous (R: 세로 방향 유지, 단 계산 혼동을
// 막기 위해 블록을 쌓을 때마다 실시간 가로 수식 문자열을 함께 표시).
export function MathTowerAttemptBanner({
  roundStatus,
  layerCount,
  blocks,
  allSolved,
  onSubmit,
  submitting,
  error,
}: {
  roundStatus: RoundStatus;
  layerCount: number;
  blocks: Block[];
  allSolved: boolean;
  onSubmit: (blockIndices: number[]) => Promise<void>;
  submitting: boolean;
  error: string | null;
}) {
  const [selectedBlocks, setSelectedBlocks] = useState<number[]>([]);

  // allSolved blocks interaction too, not just the UI branch below -- a
  // belt-and-suspenders match for the submit route's own server-side
  // guard (client disabling alone never stops a direct API call, but it
  // should still stop THIS banner's own block clicks once the state poll
  // reports every combo found).
  const canInteract = roundStatus === "OPEN" && !allSolved && !submitting;

  // 다 맞췄으면 블록 선택/제출 UI 대신 대기 안내만 보여준다 (R: 더 이상
  // 제출 못 하게 막고, 라운드 종료까지 기다리라고 안내). ROUND_FINISHED의
  // "라운드 종료 / 진행자가 다음으로 넘어가면 이어서 진행됩니다" 안내와 같은
  // 톤/구조를 재사용.
  if (roundStatus === "OPEN" && allSolved) {
    return (
      <div className="flex flex-col items-center gap-1">
        <p className="text-base font-semibold text-zinc-900">모든 정답을 맞췄습니다</p>
        <p className="text-sm text-zinc-500">라운드가 끝나면 다음으로 넘어갑니다.</p>
      </div>
    );
  }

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

  function handleLayerSlotClick(slotIndex: number) {
    if (!canInteract) return;
    setSelectedBlocks((prev) => prev.slice(0, slotIndex));
  }

  async function handleSubmit() {
    if (selectedBlocks.length !== layerCount) return;
    await onSubmit(selectedBlocks);
    setSelectedBlocks([]);
  }

  const canSubmit = canInteract && selectedBlocks.length === layerCount;
  const listDisabled = !canInteract;
  const filledBlocks = selectedBlocks.map((index) => blocks[index]);
  const liveExpression =
    selectedBlocks.length > 0 ? buildLiveExpression(blocks, selectedBlocks) : null;

  return (
    <div className="flex flex-col items-center gap-4">
      <MathTowerLayerStack
        layerCount={layerCount}
        filledBlocks={filledBlocks}
        onSlotClick={handleLayerSlotClick}
        interactive={canInteract}
      />

      <p className="min-h-6 text-lg font-semibold tracking-wide text-zinc-700">
        {liveExpression ?? " "}
      </p>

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
