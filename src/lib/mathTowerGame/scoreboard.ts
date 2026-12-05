import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";
import { assignRanks } from "@/lib/standings";

export type MathTowerStanding = {
  participantId: string;
  nickname: string;
  totalPoints: number;
  rank: number;
};

// Individual-mode only (R: 팀전에서는 개인의 점수가 따로 없어야 해 -- team
// mode uses teamTotals.ts instead, never this function). Same pattern
// as devils-plan's buildDevilsPlanStandings: cumulative points across
// every CORRECT/WRONG attempt, summed from
// math_tower_attempts.points_delta, grouped by participant.
export async function buildMathTowerStandings(
  admin: ReturnType<typeof createAdminClient>,
  runId: string,
  participants: { id: string; nickname: string }[],
): Promise<MathTowerStanding[]> {
  const { data: attempts } = await admin
    .from("math_tower_attempts")
    .select("participant_id, points_delta")
    .eq("run_id", runId);

  const totals = new Map<string, number>();
  for (const p of participants) totals.set(p.id, 0);
  for (const a of attempts ?? []) {
    totals.set(a.participant_id, (totals.get(a.participant_id) ?? 0) + a.points_delta);
  }

  const sorted = participants
    .map((p) => ({ participantId: p.id, nickname: p.nickname, totalPoints: totals.get(p.id) ?? 0 }))
    .sort((a, b) => b.totalPoints - a.totalPoints);
  return assignRanks(sorted, (s) => s.totalPoints);
}
