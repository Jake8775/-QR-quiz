"use client";

import { displayOperator, formatDisplayExpression } from "@/lib/devilsPlan/format";
import type { GeneratedRound } from "@/lib/devilsPlan/generateRound";

// Presenter-only preview during room setup -- unlike the in-game grids
// (participant's selectable one, presenter's read-only live one), this
// one shows the answers too: the presenter is a trusted party setting
// up the room, so there's no reason to hide anything they're about to
// confirm.
//
// Presenter-only screen, desktop-only -- always 2 columns, no
// responsive 1-column fallback: 3x3 grid (centered) on the left,
// "정답 N개" list on the right so both are visible at a glance.
export function DevilsPlanGridPreview({ round }: { round: GeneratedRound }) {
  return (
    <div className="grid grid-cols-2 gap-6">
      <div className="mx-auto w-full max-w-xs">
        <div className="grid grid-cols-3 gap-2">
          {round.terms.map((term, index) => (
            <div
              key={index}
              className="flex aspect-square w-full items-center justify-center rounded-lg border-2 border-zinc-300 bg-white text-2xl font-bold text-zinc-900"
            >
              {index !== 0 && (
                <span className="text-zinc-500">{displayOperator(term.operator)}</span>
              )}
              {term.number}
            </div>
          ))}
        </div>

        <p className="mt-4 text-center text-2xl font-bold text-zinc-900">
          목표: {round.targetNumber}
        </p>
      </div>

      <div>
        <p className="mb-1 text-sm font-medium text-zinc-500">
          정답 {round.answerCombinations.length}개
        </p>
        <div className="flex flex-col gap-1">
          {round.answerCombinations.map((combo, i) => (
            <div
              key={i}
              className="rounded-md bg-zinc-50 px-3 py-2 text-base text-zinc-700"
            >
              {formatDisplayExpression(combo.displayExpression)} = {round.targetNumber}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
