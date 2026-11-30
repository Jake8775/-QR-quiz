"use client";

import { formatDisplayExpression } from "@/lib/devilsPlan/format";

export type RevealedCombo = {
  displayExpression: string;
  foundByNickname?: string | null;
};

// Shown while a round is still in progress (QUESTION_OPEN), on both the
// presenter dashboard and the participant screen -- participants look
// over the presenter's shoulder too, so "which answers have already
// been found" needs the same large, legible treatment as the setup
// wizard's answer-count preview, not just a small inline counter.
export function DevilsPlanRevealedAnswersList({
  targetNumber,
  revealedCombos,
}: {
  targetNumber: number;
  revealedCombos: RevealedCombo[];
}) {
  if (revealedCombos.length === 0) {
    return <p className="text-sm text-zinc-400">아직 맞힌 사람이 없습니다.</p>;
  }

  return (
    <div className="flex flex-col gap-1">
      {revealedCombos.map((combo, i) => (
        <div
          key={i}
          className="flex items-center justify-between gap-2 rounded-md bg-green-50 px-3 py-2 text-base font-semibold text-green-800"
        >
          <span>
            {formatDisplayExpression(combo.displayExpression)} = {targetNumber}
          </span>
          {combo.foundByNickname && (
            <span className="shrink-0 text-sm font-medium text-green-600">
              {combo.foundByNickname}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
