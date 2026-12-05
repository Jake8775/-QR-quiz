"use client";

import { BaseballStandingsList } from "./BaseballStandingsList";

// Final screen: the round-win leader(s) get a big gold-medal card (tied
// winners are all shown, per R8 -- co-champions rather than picking one
// arbitrarily), then the full standings below.
export function BaseballWinnerBoard({
  standings,
}: {
  standings: { nickname: string; roundWins: number; rank: number }[];
}) {
  const topWins = standings[0]?.roundWins ?? 0;
  const winners = standings.filter((s) => s.roundWins === topWins && topWins > 0);

  return (
    <div className="flex flex-col items-center gap-8">
      <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-yellow-400 bg-yellow-50 px-12 py-10">
        <span className="text-7xl">🥇</span>
        <p className="text-center text-4xl font-bold text-yellow-900 sm:text-5xl">
          {winners.length > 0 ? winners.map((w) => w.nickname).join(", ") : "우승자 없음"}
        </p>
        <p className="text-lg text-yellow-700">{topWins}라운드 승리</p>
      </div>

      <div className="w-full max-w-md">
        <p className="mb-2 text-center text-sm font-medium text-zinc-500">전체 순위</p>
        <BaseballStandingsList standings={standings} />
      </div>
    </div>
  );
}
