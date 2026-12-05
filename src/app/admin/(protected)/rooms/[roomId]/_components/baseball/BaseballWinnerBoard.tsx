"use client";

import { BaseballStandingsList } from "./BaseballStandingsList";
import { GroupRankingList } from "../GroupRankingList";

type GroupScoreRow = {
  groupId: string;
  name: string;
  averageScore: number;
  members: { nickname: string; totalPoints: number }[];
};

// Final screen: the round-win leader(s) get a big gold-medal card (tied
// winners are all shown, per R8 -- co-champions rather than picking one
// arbitrarily), then the full standings below. Team mode additionally
// shows team-average round wins alongside individual standings, same
// 2-column layout as LobbyClient.tsx's FINISHED screen for GROUP/TEAM
// (GroupRankingList's "점" label literally says 점 either way -- here
// it's actually average round wins, but reusing the shared component
// was judged clearer than forking it just for a label).
export function BaseballWinnerBoard({
  standings,
  teamScores,
}: {
  standings: { nickname: string; roundWins: number; rank: number }[];
  teamScores?: GroupScoreRow[];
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

      <div className={teamScores ? "grid w-full max-w-4xl grid-cols-1 gap-8 lg:grid-cols-2" : "w-full max-w-md"}>
        <div className="flex flex-col gap-2">
          {teamScores && (
            <p className="text-center text-sm font-medium text-zinc-500">개인 순위</p>
          )}
          {!teamScores && (
            <p className="mb-2 text-center text-sm font-medium text-zinc-500">전체 순위</p>
          )}
          <BaseballStandingsList standings={standings} />
        </div>
        {teamScores && (
          <div className="flex flex-col gap-2">
            <p className="text-center text-sm font-medium text-zinc-500">팀 순위</p>
            <GroupRankingList groups={teamScores} />
          </div>
        )}
      </div>
    </div>
  );
}
