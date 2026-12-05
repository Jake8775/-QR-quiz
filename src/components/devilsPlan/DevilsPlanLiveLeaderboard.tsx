"use client";

// Shared by the presenter dashboard and the participant screen -- shows
// the top 4 by cumulative points while a round is in progress
// (QUESTION_OPEN), unlike DevilsPlanStandingsList/DevilsPlanWinnerBoard
// which only render the final GAME_FINISHED ranking.
//
// large matches CubeProgressDashboard's standings card (same gray-row
// treatment, text-lg) so the two sub-games' presenter screens read at
// the same size; the participant screen keeps the original compact
// card (large=false) since it's competing with the claim/submit UI for
// a mobile-width column.
export function DevilsPlanLiveLeaderboard({
  standings,
  large = false,
}: {
  standings: { participantId: string; nickname: string; totalPoints: number; rank: number }[];
  large?: boolean;
}) {
  const top4 = standings.slice(0, 4);
  if (top4.length === 0) return null;

  if (large) {
    return (
      <div className="flex flex-col gap-1.5">
        {top4.map((s) => (
          <div
            key={s.participantId}
            className="flex items-center justify-between rounded-md bg-zinc-50 px-3 py-2.5 text-lg"
          >
            <span className="w-6 text-zinc-400">{s.rank}</span>
            <span className="flex-1 truncate font-medium text-zinc-700">{s.nickname}</span>
            <span className="font-semibold text-zinc-900">{s.totalPoints}점</span>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-3">
      <p className="mb-1.5 text-sm font-medium text-zinc-500">실시간 순위</p>
      <div className="flex flex-col gap-1">
        {top4.map((s) => (
          <div key={s.participantId} className="flex items-center gap-2 text-base">
            <span className="w-4 shrink-0 text-zinc-400">{s.rank}</span>
            <span className="flex-1 truncate font-medium text-zinc-700">{s.nickname}</span>
            <span className="shrink-0 font-semibold text-zinc-900">{s.totalPoints}점</span>
          </div>
        ))}
      </div>
    </div>
  );
}
