"use client";

export type BaseballGuessRow = {
  roundIndex: number;
  nickname: string;
  guess: string | null;
  strikes: number;
  balls: number;
  outs: number;
  isTimeout: boolean;
};

// Shared between the presenter dashboard and every participant's own
// screen (요구사항10: both sides see the same running history).
export function BaseballHistoryTable({ rows }: { rows: BaseballGuessRow[] }) {
  if (rows.length === 0) {
    return <p className="text-sm text-zinc-400">아직 시도한 사람이 없습니다.</p>;
  }

  return (
    <div className="flex flex-col gap-1">
      {rows
        .slice()
        .reverse()
        .map((row, i) => (
          <div
            key={i}
            className="flex items-center justify-between gap-2 rounded-md bg-zinc-50 px-3 py-2 text-sm"
          >
            <span className="shrink-0 text-zinc-400">R{row.roundIndex + 1}</span>
            <span className="flex-1 truncate font-medium text-zinc-700">{row.nickname}</span>
            {row.isTimeout ? (
              <span className="font-medium text-red-500">시간 초과</span>
            ) : (
              <>
                <span className="tracking-widest text-zinc-500">{row.guess}</span>
                <span className="shrink-0 font-semibold text-zinc-900">
                  {row.strikes}S {row.balls}B {row.outs}O
                </span>
              </>
            )}
          </div>
        ))}
    </div>
  );
}
