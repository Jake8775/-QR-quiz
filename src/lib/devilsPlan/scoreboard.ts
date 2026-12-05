import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";
import { assignRanks } from "@/lib/standings";

export type DevilsPlanStanding = {
  participantId: string;
  nickname: string;
  totalPoints: number;
  rank: number;
};

// Unlike baseball's round-win tally, devils-plan ranks by cumulative
// fixed points (R2/R7~R9) across every CORRECT/WRONG/TIMEOUT attempt --
// summed from devils_plan_attempts.points_delta, grouped by
// participant. Shared between the presenter and participant polling
// routes so both compute the same ranking the same way.
export async function buildDevilsPlanStandings(
  admin: ReturnType<typeof createAdminClient>,
  runId: string,
  participants: { id: string; nickname: string }[],
): Promise<DevilsPlanStanding[]> {
  const { data: attempts } = await admin
    .from("devils_plan_attempts")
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
