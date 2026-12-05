"use client";

// Individual-mode only -- team mode uses MathTowerTeamLeaderboard
// instead (there is no per-participant total to rank in team mode, R:
// 팀전에서는 개인의 점수가 따로 없어야 해). Shown while a round is in
// progress, same role as DevilsPlanLiveLeaderboard.
export function MathTowerLiveLeaderboard({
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
