"use client";

// Sister component to RankingList -- same medal visual language, but
// ranked by round-win count instead of points (same relationship as
// GroupRankingList is to RankingList).
const MEDALS = ["🥇", "🥈", "🥉"];
const MEDAL_STYLES = [
  "border-yellow-400 bg-yellow-50 text-yellow-900",
  "border-zinc-400 bg-zinc-100 text-zinc-800",
  "border-orange-400 bg-orange-50 text-orange-900",
];

export function BaseballStandingsList({
  standings,
}: {
  standings: { nickname: string; roundWins: number; rank: number }[];
}) {
  return (
    <div className="flex w-full flex-col gap-2">
      {standings.map((row) => {
        const medalIndex = row.rank - 1;
        const isMedal = medalIndex < 3 && row.roundWins > 0;
        return (
          <div
            key={row.nickname}
            className={`flex items-center gap-3 rounded-lg border px-4 py-2 ${
              isMedal ? MEDAL_STYLES[medalIndex] : "border-zinc-200 bg-white text-zinc-900"
            }`}
          >
            <span className={isMedal ? "text-2xl" : "w-6 text-sm text-zinc-400"}>
              {isMedal ? MEDALS[medalIndex] : row.rank}
            </span>
            <span className="flex-1 truncate font-medium">{row.nickname}</span>
            <span className="font-semibold">{row.roundWins}승</span>
          </div>
        );
      })}
    </div>
  );
}
