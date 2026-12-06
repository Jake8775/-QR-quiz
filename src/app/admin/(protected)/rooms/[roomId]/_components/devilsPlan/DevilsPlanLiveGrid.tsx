"use client";

import { displayOperator } from "@/lib/devilsPlan/format";

type Term = { operator: "+" | "-" | "*" | "/"; number: number };

// Read-only presenter view of the current round's 3x3 grid -- unlike
// the participant's DevilsPlanGrid, nothing here is clickable; it only
// highlights which cells belong to already-revealed answer combos.
//
// unsolvedCellSets is only non-empty once ROUND_FINISHED (the caller's
// unsolvedCombos stays [] while OPEN/CLAIMED, same security posture as
// revealedCombos' cellIndexOptions never changing). A cell can appear in
// both revealedCellSets and unsolvedCellSets when it is shared by a
// solved combo and a different, still-unsolved combo (cells may be
// reused across combos) -- "맞힌 정답" wins in that overlap (R: 맞힌 것
// 우선 표시) since a cell the presenter already revealed as correct
// should never read as "못 맞힘" just because some other combo through
// it went unsolved.
export function DevilsPlanLiveGrid({
  terms,
  revealedCellSets,
  unsolvedCellSets = [],
}: {
  terms: Term[];
  revealedCellSets: number[][];
  unsolvedCellSets?: number[][];
}) {
  const revealedFlat = new Set(revealedCellSets.flat());
  const unsolvedFlat = new Set(unsolvedCellSets.flat());

  return (
    <div className="mx-auto grid w-full max-w-xs grid-cols-3 gap-2">
      {terms.map((term, index) => {
        const wasRevealed = revealedFlat.has(index);
        const wasUnsolved = !wasRevealed && unsolvedFlat.has(index);
        return (
          <div
            key={index}
            className={`flex aspect-square w-full items-center justify-center rounded-lg border-2 text-2xl font-bold ${
              wasRevealed
                ? "border-green-400 bg-green-50 text-zinc-700"
                : wasUnsolved
                  ? "border-blue-300 bg-blue-50 text-blue-700"
                  : "border-zinc-300 bg-white text-zinc-900"
            }`}
          >
            {/* Every cell keeps its own operator -- which cell was
                leading (operator dropped) depends on which one the
                PARTICIPANT clicked first, not on array index 0 (same
                fix as DevilsPlanGridPreview's identical bug, R: 좌측위가
                10인데 +10이 맞는거아냐). */}
            <span>
              <span className="text-zinc-500">{displayOperator(term.operator)}</span>
              {term.number}
            </span>
          </div>
        );
      })}
    </div>
  );
}
