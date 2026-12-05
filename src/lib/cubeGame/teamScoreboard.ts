import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";
import type { MemberSnapshotEntry } from "@/lib/groupMode/slotDraft";
import type { GroupScoreRow } from "@/lib/groupMode/leaderboard";

// Same "average of the game-start member snapshot's individual totals"
// pattern as groupMode/leaderboard.ts' buildGroupScores, but that
// function reads the `answers` table (NORMAL/TEAM/GROUP/SOLO's scoring
// pipeline) -- cube's points live in cube_attempts.points_delta
// instead, so this is a parallel implementation rather than a direct
// reuse. groups.member_snapshot is populated by snapshotGroupMembership
// (called from start/route.ts when the room is team mode), same as
// every other mode that shows a team average.
export async function buildCubeTeamScores(
  admin: ReturnType<typeof createAdminClient>,
  runId: string,
): Promise<GroupScoreRow[]> {
  const { data: groups } = await admin
    .from("groups")
    .select("id, name, member_snapshot, created_at")
    .eq("run_id", runId)
    .order("created_at", { ascending: true });
  const { data: attempts } = await admin
    .from("cube_attempts")
    .select("participant_id, points_delta")
    .eq("run_id", runId);

  const totals = new Map<string, number>();
  for (const a of attempts ?? []) {
    totals.set(a.participant_id, (totals.get(a.participant_id) ?? 0) + a.points_delta);
  }

  return (groups ?? [])
    .map((g) => {
      const snapshot = (g.member_snapshot ?? []) as MemberSnapshotEntry[];
      const members = snapshot.map((m) => ({
        nickname: m.nickname,
        totalPoints: totals.get(m.participantId) ?? 0,
      }));
      const averageScore =
        members.length > 0
          ? members.reduce((sum, m) => sum + m.totalPoints, 0) / members.length
          : 0;
      return { groupId: g.id, name: g.name, averageScore, members };
    })
    .sort((a, b) => b.averageScore - a.averageScore);
}
