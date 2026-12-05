"use client";

// Individual-mode only -- team mode renders MathTowerTeamWinnerBanner
// instead. Identical to DevilsPlanWinnerBanner.
export function MathTowerWinnerBanner({
  standings,
}: {
  standings: { nickname: string; totalPoints: number; rank: number }[];
}) {
  const topPoints = standings[0]?.totalPoints ?? 0;
  const winners = standings.filter((s) => s.totalPoints === topPoints && topPoints > 0);

  return (
    <div className="flex w-full flex-col items-center gap-6">
      <div className="flex flex-col items-center gap-2 rounded-xl border-2 border-yellow-400 bg-yellow-50 px-8 py-6">
        <span className="text-5xl">🥇</span>
        <p className="text-center text-xl font-bold text-yellow-900">
          {winners.length > 0 ? winners.map((w) => w.nickname).join(", ") : "우승자 없음"}
        </p>
        <p className="text-sm text-yellow-700">{topPoints}점</p>
      </div>

      <div className="flex w-full flex-col gap-1">
        {standings.map((s) => (
          <div
            key={s.nickname}
            className="flex items-center justify-between rounded-md bg-zinc-50 px-3 py-2 text-sm"
          >
            <span className="text-zinc-400">{s.rank}</span>
            <span className="flex-1 truncate px-2 font-medium text-zinc-700">{s.nickname}</span>
            <span className="font-semibold text-zinc-900">{s.totalPoints}점</span>
          </div>
        ))}
      </div>
    </div>
  );
}
