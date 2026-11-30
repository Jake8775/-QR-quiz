"use client";

import { displayOperator } from "@/lib/devilsPlan/format";
import type { GeneratedRound } from "@/lib/devilsPlan/generateRound";

// Presenter-only preview during room setup -- unlike the in-game grids
// (participant's selectable one, presenter's read-only live one), this
// one shows the answers too: the presenter is a trusted party setting
// up the room, so there's no reason to hide anything they're about to
// confirm.
export function DevilsPlanGridPreview({ round }: { round: GeneratedRound }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-3 gap-2">
        {round.terms.map((term, index) => (
          <div
            key={index}
            className="flex h-16 items-center justify-center rounded-lg border-2 border-zinc-300 bg-white text-lg font-semibold text-zinc-900"
          >
            {index !== 0 && (
              <span className="text-zinc-400">{displayOperator(term.operator)}</span>
            )}
            {term.number}
          </div>
        ))}
      </div>

      <p className="text-center text-2xl font-bold text-zinc-900">
        목표: {round.targetNumber}
      </p>

      <div>
        <p className="mb-1 text-sm font-medium text-zinc-500">
          정답 {round.answerCombinations.length}개
        </p>
        <div className="flex flex-col gap-1">
          {round.answerCombinations.map((combo, i) => (
            <div
              key={i}
              className="rounded-md bg-zinc-50 px-3 py-1.5 text-sm text-zinc-700"
            >
              {combo.displayExpression} = {round.targetNumber}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
