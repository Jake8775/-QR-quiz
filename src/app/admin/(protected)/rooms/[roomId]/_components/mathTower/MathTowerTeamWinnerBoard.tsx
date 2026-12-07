"use client";

import { MathTowerTeamLeaderboard } from "./MathTowerTeamLeaderboard";

type MathTowerTeamTotal = { groupId: string; name: string; totalPoints: number; rank: number };

// Team-mode final screen -- unlike DevilsPlanWinnerBoard's "개인순위 +
// (팀전이면) 팀순위를 나란히" 2-column layout, this shows ONLY team
// ranking (no individual column exists in team mode, R: 팀전에서는
// 개인의 점수가 따로 없어야 해).
export function MathTowerTeamWinnerBoard({ teamTotals }: { teamTotals: MathTowerTeamTotal[] }) {
  const topPoints = teamTotals[0]?.totalPoints ?? 0;
  const winners = teamTotals.filter((t) => t.totalPoints === topPoints && topPoints > 0);

  return (
    <div className="flex flex-col items-center gap-8">
      <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-yellow-400 bg-yellow-50 px-12 py-10">
        <span className="text-7xl">🥇</span>
        <p className="text-center text-4xl font-bold text-yellow-900 sm:text-5xl">
          {winners.length > 0 ? winners.map((w) => w.name).join(", ") : "우승팀 없음"}
        </p>
        <p className="text-lg text-yellow-700">{topPoints}점</p>
      </div>

      <div className="w-full max-w-2xl">
        <p className="mb-2 text-center text-sm font-medium text-zinc-500">팀 순위</p>
        <MathTowerTeamLeaderboard teamTotals={teamTotals} large />
      </div>
    </div>
  );
}
