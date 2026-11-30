"use client";

import { displayOperator } from "@/lib/devilsPlan/format";

type Term = { operator: "+" | "-" | "*" | "/"; number: number };

// Read-only presenter view of the current round's 3x3 grid -- unlike
// the participant's DevilsPlanGrid, nothing here is clickable; it only
// highlights which cells belong to already-revealed answer combos.
export function DevilsPlanLiveGrid({
  terms,
  revealedCellSets,
}: {
  terms: Term[];
  revealedCellSets: number[][];
}) {
  const revealedFlat = new Set(revealedCellSets.flat());

  return (
    <div className="mx-auto grid w-full max-w-xs grid-cols-3 gap-2">
      {terms.map((term, index) => {
        const wasRevealed = revealedFlat.has(index);
        return (
          <div
            key={index}
            className={`flex aspect-square w-full items-center justify-center rounded-lg border-2 text-2xl font-bold ${
              wasRevealed
                ? "border-green-400 bg-green-50 text-zinc-700"
                : "border-zinc-300 bg-white text-zinc-900"
            }`}
          >
            <span>
              {index !== 0 && <span className="text-zinc-500">{displayOperator(term.operator)}</span>}
              {term.number}
            </span>
          </div>
        );
      })}
    </div>
  );
}
