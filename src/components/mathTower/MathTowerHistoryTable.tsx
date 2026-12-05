"use client";

import { formatDisplayExpression } from "@/lib/mathTowerGame/format";

export type MathTowerAttemptRow = {
  roundIndex: number;
  nickname: string;
  displayExpression: string;
  result: "CORRECT" | "WRONG";
  pointsDelta: number;
};

// No TIMEOUT result here (unlike devils-plan/cube/baseball) -- nobody
// holds a turn in this game, so there is no individual to time out (R:
// 락 없는 동시제출형).
const RESULT_LABEL: Record<MathTowerAttemptRow["result"], string> = {
  CORRECT: "정답",
  WRONG: "오답",
};
const RESULT_CLASS: Record<MathTowerAttemptRow["result"], string> = {
  CORRECT: "text-green-700",
  WRONG: "text-red-500",
};

// Shared between the presenter dashboard and every participant's own
// screen, same role as DevilsPlanHistoryTable.
export function MathTowerHistoryTable({
  rows,
  large = false,
}: {
  rows: MathTowerAttemptRow[];
  large?: boolean;
}) {
  if (rows.length === 0) {
    return <p className="text-sm text-zinc-400">아직 제출한 사람이 없습니다.</p>;
  }

  const textSizeClass = large ? "text-lg" : "text-base";

  return (
    <div className="flex flex-col gap-1.5">
      {rows
        .slice()
        .reverse()
        .map((row, i) => (
          <div
            key={i}
            className={`flex items-center gap-3 rounded-md bg-zinc-50 px-3 py-2.5 ${textSizeClass}`}
          >
            <span className="flex-1 truncate font-medium text-zinc-700">{row.nickname}</span>
            <span className="tracking-wide text-zinc-500">
              {formatDisplayExpression(row.displayExpression)}
            </span>
            <span className={`shrink-0 font-semibold ${RESULT_CLASS[row.result]}`}>
              {RESULT_LABEL[row.result]} {row.pointsDelta > 0 ? "+" : ""}
              {row.pointsDelta}
            </span>
          </div>
        ))}
    </div>
  );
}
