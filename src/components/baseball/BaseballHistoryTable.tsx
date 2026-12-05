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
//
// allowMultiColumn defaults to false because the participant screen is
// mobile-width (max-w-sm) where a multi-column layout has no room to
// breathe -- only the presenter dashboard (wide, meant to be read by
// the whole room from a distance) opts in. Column count is a
// deterministic function of row count rather than a measured
// container width, since CSS multi-column (`columns-N`) already
// reflows items into however many columns fit -- this just caps how
// many it's allowed to use as the list grows.
export function BaseballHistoryTable({
  rows,
  allowMultiColumn = false,
}: {
  rows: BaseballGuessRow[];
  allowMultiColumn?: boolean;
}) {
  if (rows.length === 0) {
    return <p className="text-sm text-zinc-400">아직 시도한 사람이 없습니다.</p>;
  }

  const columnCount = rows.length <= 8 ? 1 : rows.length <= 16 ? 2 : 3;
  const columnsClass =
    allowMultiColumn && columnCount === 3
      ? "columns-3"
      : allowMultiColumn && columnCount === 2
        ? "columns-2"
        : "columns-1";
  // allowMultiColumn is only ever passed true by the wide presenter
  // dashboard (meant to be read across the room), so it doubles as the
  // signal for a larger size too -- the mobile participant screen stays
  // at text-base where text-lg would crowd the max-w-sm container.
  const textSizeClass = allowMultiColumn ? "text-lg" : "text-base";

  return (
    <div className={`${columnsClass} gap-3`}>
      {rows
        .slice()
        .reverse()
        .map((row, i) => (
          <div
            key={i}
            className={`mb-1.5 flex items-center gap-3 break-inside-avoid rounded-md bg-zinc-50 px-3 py-2.5 ${textSizeClass}`}
          >
            <span className="flex-1 truncate font-medium text-zinc-700">{row.nickname}</span>
            {row.isTimeout ? (
              <span className="font-medium text-red-500">시간 초과</span>
            ) : (
              <>
                <span className="tracking-widest text-zinc-500">{row.guess}</span>
                {/* strikes===0 && balls===0 means every digit was a miss
                    (outs always equals digitCount in that case) -- shown
                    as a single red "ALL OUT" instead of "0S 0B NO" so
                    participants can tell at a glance, without having to
                    read three separate numbers (R: 모든 숫자가 S와 B가
                    없다는 의미로 바로 판단하기 쉽게). */}
                {row.strikes === 0 && row.balls === 0 ? (
                  <span className="shrink-0 font-bold text-red-600">ALL OUT</span>
                ) : (
                  <span className="shrink-0 font-semibold text-zinc-900">
                    {row.strikes}S {row.balls}B {row.outs}O
                  </span>
                )}
              </>
            )}
          </div>
        ))}
    </div>
  );
}
