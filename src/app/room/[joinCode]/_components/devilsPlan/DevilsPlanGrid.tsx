"use client";

import { displayOperator } from "@/lib/devilsPlan/format";

type Term = { operator: "+" | "-" | "*" | "/"; number: number };

// 3x3 selectable grid -- participants click cells in order (①②③
// badges) to build a 3-term expression, then submit. The first clicked
// cell drops its own operator when the server builds the expression
// (buildExpression), so it's shown de-emphasized here as a hint.
export function DevilsPlanGrid({
  terms,
  selectedCells,
  revealedCellSets,
  onCellClick,
  disabled,
}: {
  terms: Term[];
  selectedCells: number[];
  revealedCellSets: number[][];
  onCellClick: (index: number) => void;
  disabled: boolean;
}) {
  const revealedFlat = new Set(revealedCellSets.flat());

  return (
    <div className="mx-auto grid w-full max-w-xs grid-cols-3 gap-2">
      {terms.map((term, index) => {
        const selectionOrder = selectedCells.indexOf(index);
        const isSelected = selectionOrder !== -1;
        const isFirstSelected = selectionOrder === 0;
        const wasRevealed = revealedFlat.has(index);

        return (
          <button
            key={index}
            type="button"
            onClick={() => onCellClick(index)}
            disabled={disabled}
            className={`relative flex aspect-square w-full flex-col items-center justify-center rounded-lg border-2 text-2xl font-bold transition-colors disabled:cursor-not-allowed ${
              isSelected
                ? "border-blue-500 bg-blue-50 text-blue-900"
                : wasRevealed
                  ? "border-green-300 bg-green-50 text-zinc-700"
                  : "border-zinc-300 bg-white text-zinc-900 hover:border-zinc-400 disabled:opacity-60"
            }`}
          >
            {isSelected && (
              <span className="absolute left-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-blue-500 text-xs font-bold text-white">
                {selectionOrder + 1}
              </span>
            )}
            {wasRevealed && !isSelected && (
              <span className="absolute right-1 top-1 text-green-600">✓</span>
            )}
            <span>
              {!isFirstSelected && (
                <span className="text-zinc-500">{displayOperator(term.operator)}</span>
              )}
              {term.number}
            </span>
          </button>
        );
      })}
    </div>
  );
}
