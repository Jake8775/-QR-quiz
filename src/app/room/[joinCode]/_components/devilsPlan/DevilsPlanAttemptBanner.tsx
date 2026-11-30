"use client";

import { useEffect, useState } from "react";
import { DevilsPlanGrid } from "./DevilsPlanGrid";

type Term = { operator: "+" | "-" | "*" | "/"; number: number };
type RoundStatus = "OPEN" | "CLAIMED" | "ROUND_FINISHED" | "GAME_FINISHED";

function computeRemaining(expiresAt: string): number {
  return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 1000));
}

// First-come-first-served, unlike baseball's seat-rotation banner: the
// grid is always visible (read-only when not holding the lock), and
// "정답시도?" is enabled whenever round_status is OPEN regardless of
// who's asking -- the claim request itself is what decides who wins
// the race.
export function DevilsPlanAttemptBanner({
  isMyTurn,
  holderNickname,
  roundStatus,
  claimExpiresAt,
  terms,
  revealedCombos,
  onClaim,
  onSubmit,
  submitting,
  error,
}: {
  isMyTurn: boolean;
  holderNickname: string | null;
  roundStatus: RoundStatus;
  claimExpiresAt: string | null;
  terms: Term[];
  revealedCombos: { cellIndexOptions: number[][] }[];
  onClaim: () => void;
  onSubmit: (cellIndices: number[]) => void;
  submitting: boolean;
  error: string | null;
}) {
  const [selectedCells, setSelectedCells] = useState<number[]>([]);
  const [remaining, setRemaining] = useState<number | null>(() =>
    claimExpiresAt ? computeRemaining(claimExpiresAt) : null,
  );

  useEffect(() => {
    if (!claimExpiresAt) return;
    const interval = setInterval(() => setRemaining(computeRemaining(claimExpiresAt)), 500);
    return () => clearInterval(interval);
  }, [claimExpiresAt]);

  const revealedCellSets = revealedCombos.flatMap((c) => c.cellIndexOptions);

  function handleCellClick(index: number) {
    if (!isMyTurn || roundStatus !== "CLAIMED") return;
    setSelectedCells((prev) => {
      if (prev.includes(index)) {
        // Tapping an already-selected cell un-selects it and everything
        // chosen after it, since re-ordering mid-pick would be confusing.
        return prev.slice(0, prev.indexOf(index));
      }
      if (prev.length >= 3) return prev;
      return [...prev, index];
    });
  }

  const canSubmit = isMyTurn && roundStatus === "CLAIMED" && selectedCells.length === 3;
  const gridDisabled = !(isMyTurn && roundStatus === "CLAIMED") || submitting;

  return (
    <div className="flex flex-col items-center gap-4">
      <DevilsPlanGrid
        terms={terms}
        selectedCells={selectedCells}
        revealedCellSets={revealedCellSets}
        onCellClick={handleCellClick}
        disabled={gridDisabled}
      />

      {isMyTurn && roundStatus === "CLAIMED" ? (
        <div className="flex w-full flex-col items-center gap-2">
          <p className="text-sm text-zinc-500">
            남은 시간 <span className="font-semibold text-zinc-900">{remaining}초</span>
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setSelectedCells([])}
              disabled={selectedCells.length === 0 || submitting}
              className="rounded-md border border-zinc-300 px-4 py-2 text-sm text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-50"
            >
              선택 취소
            </button>
            <button
              type="button"
              onClick={() => onSubmit(selectedCells)}
              disabled={!canSubmit || submitting}
              className="rounded-md bg-zinc-900 px-6 py-2 text-sm font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-50"
            >
              제출하기
            </button>
          </div>
        </div>
      ) : roundStatus === "CLAIMED" ? (
        <div className="flex flex-col items-center gap-1">
          <p className="text-sm text-zinc-700">{holderNickname ?? "다른 참가자"}님 시도 중</p>
          {remaining !== null && <p className="text-xs text-zinc-400">남은 시간 {remaining}초</p>}
        </div>
      ) : (
        <button
          type="button"
          onClick={onClaim}
          disabled={submitting || roundStatus !== "OPEN"}
          className="rounded-md bg-zinc-900 px-8 py-3 text-lg font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-50"
        >
          정답시도?
        </button>
      )}

      {error && <p className="text-center text-sm text-red-600">{error}</p>}
    </div>
  );
}
