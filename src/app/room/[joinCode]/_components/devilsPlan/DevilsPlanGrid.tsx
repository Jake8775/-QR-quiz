"use client";

import { displayOperator } from "@/lib/devilsPlan/format";

type Term = { operator: "+" | "-" | "*" | "/"; number: number };

// 3x3 selectable grid -- participants click cells in order (①②③
// badges) to build a 3-term expression, then submit. The first clicked
// cell drops its own operator when the server builds the expression
// (buildExpression), so it's shown de-emphasized here as a hint.
//
// Deliberately does NOT mark cells belonging to already-revealed combos
// (R: 정답 맞춘 칸에 뜨는 체크표시가 라운드 끝날 때까지 안 사라지는 게
// 버그) -- a single cell can be part of several different answer
// combos, so a per-cell "already solved" mark falsely implies every
// combo touching that cell is done. The "맞힌 정답" list below the grid
// (DevilsPlanRevealedAnswersList) is the one place that information
// belongs.
export function DevilsPlanGrid({
  terms,
  selectedCells,
  onCellClick,
  disabled,
}: {
  terms: Term[];
  selectedCells: number[];
  onCellClick: (index: number) => void;
  disabled: boolean;
}) {
  return (
    <div className="mx-auto grid w-full max-w-xs grid-cols-3 gap-2">
      {terms.map((term, index) => {
        const selectionOrder = selectedCells.indexOf(index);
        const isSelected = selectionOrder !== -1;
        const isFirstSelected = selectionOrder === 0;

        return (
          <button
            key={index}
            type="button"
            onClick={() => onCellClick(index)}
            disabled={disabled}
            className={`relative flex aspect-square w-full flex-col items-center justify-center rounded-lg border-2 text-2xl font-bold transition-colors disabled:cursor-not-allowed ${
              isSelected
                ? "border-blue-500 bg-blue-50 text-blue-900"
                : "border-zinc-300 bg-white text-zinc-900 hover:border-zinc-400 disabled:opacity-60"
            }`}
          >
            {isSelected && (
              <span className="absolute left-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-blue-500 text-xs font-bold text-white">
                {selectionOrder + 1}
              </span>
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
