"use client";

import { formatDisplayExpression } from "@/lib/mathTowerGame/format";

export type RevealedCombo = { displayExpression: string };

// Used for three different lists across the UI: a participant's own
// solved combos, a team's shared solved combos, and (once
// ROUND_FINISHED) every combo revealed to everyone -- unlike
// DevilsPlanRevealedAnswersList there's no foundByNickname, since
// math-tower's progress is participant/team-scoped rather than a
// single global "who consumed this" owner (R: 참가자/팀별 독립 진행).
export function MathTowerRevealedAnswersList({
  targetNumber,
  combos,
  emptyLabel,
  large = false,
}: {
  targetNumber: number;
  combos: RevealedCombo[];
  emptyLabel: string;
  large?: boolean;
}) {
  if (combos.length === 0) {
    return <p className="text-sm text-zinc-400">{emptyLabel}</p>;
  }

  const textSizeClass = large ? "text-lg" : "text-base";

  return (
    <div className="flex flex-col gap-1.5">
      {combos.map((combo, i) => (
        <div
          key={i}
          className={`rounded-md bg-green-50 px-3 py-2.5 font-semibold text-green-800 ${textSizeClass}`}
        >
          {formatDisplayExpression(combo.displayExpression)} = {targetNumber}
        </div>
      ))}
    </div>
  );
}
