"use client";

import { MathTowerStandingsList } from "./MathTowerStandingsList";

// Individual-mode final screen only -- team mode renders
// MathTowerTeamWinnerBoard instead (no individual standings column at
// all in team mode, R: 팀전에서는 개인의 점수가 따로 없어야 해).
export function MathTowerWinnerBoard({
  standings,
}: {
  standings: { nickname: string; totalPoints: number; rank: number }[];
}) {
  const topPoints = standings[0]?.totalPoints ?? 0;
  const winners = standings.filter((s) => s.totalPoints === topPoints && topPoints > 0);

  return (
    <div className="flex flex-col items-center gap-8">
      <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-yellow-400 bg-yellow-50 px-12 py-10">
        <span className="text-7xl">🥇</span>
        <p className="text-center text-4xl font-bold text-yellow-900 sm:text-5xl">
          {winners.length > 0 ? winners.map((w) => w.nickname).join(", ") : "우승자 없음"}
        </p>
        <p className="text-lg text-yellow-700">{topPoints}점</p>
      </div>

      <div className="w-full max-w-md">
        <p className="mb-2 text-center text-sm font-medium text-zinc-500">전체 순위</p>
        <MathTowerStandingsList standings={standings} />
      </div>
    </div>
  );
}
