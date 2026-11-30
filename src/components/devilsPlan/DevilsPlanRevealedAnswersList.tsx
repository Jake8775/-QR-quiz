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
//
// large bumps the row text to match the presenter dashboard's other
// text-lg sections (leaderboard, history); the participant screen keeps
// the original text-base in its mobile-width column.
export function DevilsPlanRevealedAnswersList({
  targetNumber,
  revealedCombos,
  large = false,
}: {
  targetNumber: number;
  revealedCombos: RevealedCombo[];
  large?: boolean;
}) {
  if (revealedCombos.length === 0) {
    return <p className="text-sm text-zinc-400">아직 맞힌 사람이 없습니다.</p>;
  }

  const textSizeClass = large ? "text-lg" : "text-base";

  return (
    <div className="flex flex-col gap-1.5">
      {revealedCombos.map((combo, i) => (
        <div
          key={i}
          className={`flex items-center justify-between gap-2 rounded-md bg-green-50 px-3 py-2.5 font-semibold text-green-800 ${textSizeClass}`}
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
