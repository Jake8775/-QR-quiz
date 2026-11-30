"use client";

import { useState } from "react";
import { DevilsPlanGrid } from "./DevilsPlanGrid";

type Term = { operator: "+" | "-" | "*" | "/"; number: number };
type RoundStatus = "OPEN" | "CLAIMED" | "ROUND_FINISHED" | "GAME_FINISHED";

// First-come-first-served, unlike baseball's seat-rotation banner: the
// grid is always visible (read-only when not holding the lock), and
// "정답시도?" is enabled whenever round_status is OPEN regardless of
// who's asking -- the claim request itself is what decides who wins
// the race. The big countdown itself lives at the top of
// DevilsPlanParticipantClient (CountdownTimer, visible to everyone),
// not in this banner.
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

  // Belt-and-suspenders reset, done during render (not an effect) so it
  // takes effect before this render ever paints a stale selection: the
  // parent's key (round/holder/status) already remounts this component
  // for the common case, but if the SAME participant submits and then
  // re-claims before the next 2.5s poll lands, two consecutive polls can
  // both show isMyTurn=true/roundStatus=CLAIMED with no observed OPEN
  // state in between -- the key never changes, so no remount happens,
  // and a stale selection would otherwise survive into the new attempt
  // (reported bug: 체크표시가 리셋되지 않고 남아있음). claimExpiresAt is a
  // fresh timestamp on every single claim (including the same
  // participant re-claiming), so tracking the last-seen value and
  // clearing the selection whenever it changes catches that no-remount
  // case too.
  const [lastClaimExpiresAt, setLastClaimExpiresAt] = useState(claimExpiresAt);
  if (claimExpiresAt !== lastClaimExpiresAt) {
    setLastClaimExpiresAt(claimExpiresAt);
    setSelectedCells([]);
  }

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
