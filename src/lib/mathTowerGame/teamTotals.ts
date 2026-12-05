import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";
import { assignRanks } from "@/lib/standings";

// Team mode only (R: 팀전에서는 개인의 점수가 따로 없어야 해 -- 내가 맞추면
// 팀이 맞췄다고 인정, 내가 틀려도 팀이 틀리는거다). This is NOT
// GroupScoreRow's "average of member totals" shape (teamScoreboard.ts's
// pattern in the other 3 brain games) -- there is no per-member total to
// average, since math_tower_attempts.group_id already IS the scoring
// unit. totalPoints sums points_delta directly by group_id.
export type MathTowerTeamTotal = {
  groupId: string;
  name: string;
  totalPoints: number;
  rank: number;
};

export async function buildMathTowerTeamTotals(
  admin: ReturnType<typeof createAdminClient>,
  runId: string,
): Promise<MathTowerTeamTotal[]> {
  const { data: groups } = await admin
    .from("groups")
    .select("id, name, created_at")
    .eq("run_id", runId)
    .order("created_at", { ascending: true });
  const { data: attempts } = await admin
    .from("math_tower_attempts")
    .select("group_id, points_delta")
    .eq("run_id", runId)
    .not("group_id", "is", null);

  const totals = new Map<string, number>();
  for (const g of groups ?? []) totals.set(g.id, 0);
  for (const a of attempts ?? []) {
    if (!a.group_id) continue;
    totals.set(a.group_id, (totals.get(a.group_id) ?? 0) + a.points_delta);
  }

  const sorted = (groups ?? [])
    .map((g) => ({ groupId: g.id, name: g.name, totalPoints: totals.get(g.id) ?? 0 }))
    .sort((a, b) => b.totalPoints - a.totalPoints);
  return assignRanks(sorted, (s) => s.totalPoints);
}
