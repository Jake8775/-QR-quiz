// Shared by every MATH_GAME standings display (devils-plan/cube's
// totalPoints, baseball's roundWins) -- assigns standard sports-style
// co-ranking (1,1,3,4...) to an already-sorted (descending) array
// instead of the plain array-index numbering every *StandingsList/
// *WinnerBanner component used before (R: 승수나 점수가 같은 경우
// 순위는 어떤 규칙으로 정하지? -> 공동 순위). Pure function with no DB
// access so it can be imported from both server routes and "use
// client" components.
export function assignRanks<T>(
  sorted: T[],
  getValue: (item: T) => number,
): (T & { rank: number })[] {
  const result: (T & { rank: number })[] = [];
  let lastValue: number | null = null;
  let lastRank = 0;
  sorted.forEach((item, index) => {
    const value = getValue(item);
    if (lastValue === null || value !== lastValue) {
      lastRank = index + 1;
      lastValue = value;
    }
    result.push({ ...item, rank: lastRank });
  });
  return result;
}
