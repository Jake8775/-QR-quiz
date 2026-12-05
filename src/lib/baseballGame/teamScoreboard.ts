import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";
import type { MemberSnapshotEntry } from "@/lib/groupMode/slotDraft";
import type { GroupScoreRow } from "@/lib/groupMode/leaderboard";

// Same member-snapshot-average pattern as cubeGame/devilsPlan's
// teamScoreboard, but baseball ranks individuals by round wins (not
// points -- see buildBaseballFinalStandings), so a team's "score" here
// is the average number of rounds each of its members won.
// GroupScoreRow's `totalPoints` field is reused to carry roundWins so
// the existing GroupRankingList component can render this without
// changes.
export async function buildBaseballTeamScores(
  admin: ReturnType<typeof createAdminClient>,
  runId: string,
): Promise<GroupScoreRow[]> {
  const { data: groups } = await admin
    .from("groups")
    .select("id, name, member_snapshot, created_at")
    .eq("run_id", runId)
    .order("created_at", { ascending: true });
  const { data: roundResults } = await admin
    .from("baseball_round_results")
    .select("winner_participant_id")
    .eq("run_id", runId);

  const wins = new Map<string, number>();
  for (const r of roundResults ?? []) {
    if (!r.winner_participant_id) continue;
    wins.set(r.winner_participant_id, (wins.get(r.winner_participant_id) ?? 0) + 1);
  }

  return (groups ?? [])
    .map((g) => {
      const snapshot = (g.member_snapshot ?? []) as MemberSnapshotEntry[];
      const members = snapshot.map((m) => ({
        nickname: m.nickname,
        totalPoints: wins.get(m.participantId) ?? 0,
      }));
      const averageScore =
        members.length > 0
          ? members.reduce((sum, m) => sum + m.totalPoints, 0) / members.length
          : 0;
      return { groupId: g.id, name: g.name, averageScore, members };
    })
    .sort((a, b) => b.averageScore - a.averageScore);
}
