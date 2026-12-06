"use client";

import { formatDisplayExpression } from "@/lib/mathTowerGame/format";

export type RevealedCombo = { displayExpression: string; solved?: boolean };

// Used for three different lists across the UI: a participant's own
// solved combos (always solved=true, or the prop omitted), a team's
// shared solved combos (same), and (once ROUND_FINISHED) every combo
// revealed to everyone -- unlike DevilsPlanRevealedAnswersList there's
// no foundByNickname, since math-tower's progress is participant/
// team-scoped rather than a single global "who consumed this" owner
// (R: 참가자/팀별 독립 진행).
//
// For the "전체 정답" list, `solved` distinguishes what THIS viewer
// (participant's own screen only -- never the shared presenter screen,
// which shows every combo the same way since "누가 맞혔는지"는 참가자마다
// 다르다) personally got right (green, unchanged) vs missed (blue,
// bold) -- R: 참가자 화면에서 내가 맞췄던/못맞춘 정답 색상 구분, 배경이
// 어두워 검정보다 파란색이 잘 보임.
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
      {combos.map((combo, i) => {
        const unsolved = combo.solved === false;
        return (
          <div
            key={i}
            className={`rounded-md px-3 py-2.5 ${textSizeClass} ${
              unsolved
                ? "bg-blue-50 font-bold text-blue-700"
                : "bg-green-50 font-semibold text-green-800"
            }`}
          >
            {formatDisplayExpression(combo.displayExpression)} = {targetNumber}
          </div>
        );
      })}
    </div>
  );
}
