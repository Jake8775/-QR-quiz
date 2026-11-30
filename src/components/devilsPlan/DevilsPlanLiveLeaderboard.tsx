"use client";

// Shared by the presenter dashboard and the participant screen -- shows
// the top 4 by cumulative points while a round is in progress
// (QUESTION_OPEN), unlike DevilsPlanStandingsList/DevilsPlanWinnerBoard
// which only render the final GAME_FINISHED ranking. Deliberately tiny
// ("닉네임 — 점수" rows in one small card) so it doesn't compete with the
// grid/history table for attention.
export function DevilsPlanLiveLeaderboard({
  standings,
}: {
  standings: { participantId: string; nickname: string; totalPoints: number }[];
}) {
  const top4 = standings.slice(0, 4);
  if (top4.length === 0) return null;

  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-3">
      <p className="mb-1.5 text-sm font-medium text-zinc-500">실시간 순위</p>
      <div className="flex flex-col gap-1">
        {top4.map((s, i) => (
          <div key={s.participantId} className="flex items-center gap-2 text-base">
            <span className="w-4 shrink-0 text-zinc-400">{i + 1}</span>
            <span className="flex-1 truncate font-medium text-zinc-700">{s.nickname}</span>
            <span className="shrink-0 font-semibold text-zinc-900">{s.totalPoints}점</span>
          </div>
        ))}
      </div>
    </div>
  );
}
