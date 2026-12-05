"use client";

type MathTowerTeamTotal = { groupId: string; name: string; totalPoints: number; rank: number };

// Team-mode final participant screen -- no devils-plan equivalent
// (team mode there just adds a side-by-side team average next to
// individual standings; math-tower team mode has no individual
// standings at all, R: 팀전에서는 개인의 점수가 따로 없어야 해). Highlights
// the viewer's own team if it's provided.
export function MathTowerTeamWinnerBanner({
  teamTotals,
  myGroupId,
}: {
  teamTotals: MathTowerTeamTotal[];
  myGroupId?: string | null;
}) {
  const topPoints = teamTotals[0]?.totalPoints ?? 0;
  const winners = teamTotals.filter((t) => t.totalPoints === topPoints && topPoints > 0);

  return (
    <div className="flex w-full flex-col items-center gap-6">
      <div className="flex flex-col items-center gap-2 rounded-xl border-2 border-yellow-400 bg-yellow-50 px-8 py-6">
        <span className="text-5xl">🥇</span>
        <p className="text-center text-xl font-bold text-yellow-900">
          {winners.length > 0 ? winners.map((w) => w.name).join(", ") : "우승팀 없음"}
        </p>
        <p className="text-sm text-yellow-700">{topPoints}점</p>
      </div>

      <div className="flex w-full flex-col gap-1">
        {teamTotals.map((t) => (
          <div
            key={t.groupId}
            className={`flex items-center justify-between rounded-md px-3 py-2 text-sm ${
              t.groupId === myGroupId ? "bg-blue-50 ring-1 ring-blue-300" : "bg-zinc-50"
            }`}
          >
            <span className="text-zinc-400">{t.rank}</span>
            <span className="flex-1 truncate px-2 font-medium text-zinc-700">
              {t.name}
              {t.groupId === myGroupId && " (내 팀)"}
            </span>
            <span className="font-semibold text-zinc-900">{t.totalPoints}점</span>
          </div>
        ))}
      </div>
    </div>
  );
}
