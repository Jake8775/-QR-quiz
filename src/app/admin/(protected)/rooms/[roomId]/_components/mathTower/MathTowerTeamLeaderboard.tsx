"use client";

type MathTowerTeamTotal = { groupId: string; name: string; totalPoints: number; rank: number };

// Team mode's live/final ranking -- NOT GroupRankingList (that shape is
// member-average-based, GroupScoreRow; math-tower team scoring is a
// direct points_delta sum by group_id with no individual member totals
// to show, R: 팀전에서는 개인의 점수가 따로 없어야 해). Same medal visual
// language as MathTowerStandingsList/DevilsPlanStandingsList, just
// ranked by totalPoints directly instead of an average.
const MEDALS = ["🥇", "🥈", "🥉"];
const MEDAL_STYLES = [
  "border-yellow-400 bg-yellow-50 text-yellow-900",
  "border-zinc-400 bg-zinc-100 text-zinc-800",
  "border-orange-400 bg-orange-50 text-orange-900",
];

export function MathTowerTeamLeaderboard({
  teamTotals,
  large = false,
}: {
  teamTotals: MathTowerTeamTotal[];
  large?: boolean;
}) {
  if (teamTotals.length === 0) return null;

  if (large) {
    return (
      <div className="flex w-full flex-col gap-3">
        {teamTotals.map((t) => {
          const medalIndex = t.rank - 1;
          const isMedal = medalIndex < 3 && t.totalPoints > 0;
          return (
            <div
              key={t.groupId}
              className={`flex items-center gap-4 rounded-xl border-2 px-6 py-4 ${
                isMedal ? MEDAL_STYLES[medalIndex] : "border-zinc-200 bg-white text-zinc-900"
              }`}
            >
              <span className={isMedal ? "text-4xl sm:text-5xl" : "w-10 text-2xl text-zinc-400 sm:text-3xl"}>
                {isMedal ? MEDALS[medalIndex] : t.rank}
              </span>
              <span className={`flex-1 truncate font-semibold ${isMedal ? "text-4xl sm:text-5xl" : "text-2xl sm:text-3xl"}`}>
                {t.name}
              </span>
              <span className={`font-bold ${isMedal ? "text-4xl sm:text-5xl" : "text-2xl sm:text-3xl"}`}>
                {t.totalPoints}점
              </span>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-3">
      <p className="mb-1.5 text-sm font-medium text-zinc-500">실시간 팀 순위</p>
      <div className="flex flex-col gap-1">
        {teamTotals.map((t) => (
          <div key={t.groupId} className="flex items-center gap-2 text-base">
            <span className="w-4 shrink-0 text-zinc-400">{t.rank}</span>
            <span className="flex-1 truncate font-medium text-zinc-700">{t.name}</span>
            <span className="shrink-0 font-semibold text-zinc-900">{t.totalPoints}점</span>
          </div>
        ))}
      </div>
    </div>
  );
}
