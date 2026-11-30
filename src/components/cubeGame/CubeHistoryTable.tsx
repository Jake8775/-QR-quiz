"use client";

export type CubeAttemptRow = {
  roundIndex: number;
  nickname: string;
  submittedValue: number;
  result: "CORRECT" | "WRONG" | "TIMEOUT";
  pointsDelta: number;
};

const RESULT_LABEL: Record<CubeAttemptRow["result"], string> = {
  CORRECT: "정답",
  WRONG: "오답",
  TIMEOUT: "시간 초과",
};
const RESULT_CLASS: Record<CubeAttemptRow["result"], string> = {
  CORRECT: "text-green-700",
  WRONG: "text-red-500",
  TIMEOUT: "text-red-500",
};

// Shared between the presenter dashboard and every participant's own
// screen -- same role as DevilsPlanHistoryTable, but shows the raw
// submitted number (R6: 오답/시간초과로 제출된 숫자를 그대로 노출해도
// 됨) rather than an expression string. The correct answer itself never
// appears here even after the round ends.
//
// large defaults to false since the participant screen is mobile-width
// (max-w-sm); only the wide presenter dashboard (meant to be read
// across the room) opts in to the bigger size.
export function CubeHistoryTable({
  rows,
  large = false,
}: {
  rows: CubeAttemptRow[];
  large?: boolean;
}) {
  if (rows.length === 0) {
    return <p className="text-sm text-zinc-400">아직 시도한 사람이 없습니다.</p>;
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
            {row.result === "TIMEOUT" ? (
              <span className={`font-medium ${RESULT_CLASS.TIMEOUT}`}>시간 초과</span>
            ) : (
              <span className="tracking-wide text-zinc-500">{row.submittedValue}</span>
            )}
            <span className={`shrink-0 font-semibold ${RESULT_CLASS[row.result]}`}>
              {RESULT_LABEL[row.result]} {row.pointsDelta > 0 ? "+" : ""}
              {row.pointsDelta}
            </span>
          </div>
        ))}
    </div>
  );
}
