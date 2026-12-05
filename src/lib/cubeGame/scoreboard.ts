import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";
import { assignRanks } from "@/lib/standings";

export type CubeStanding = {
  participantId: string;
  nickname: string;
  totalPoints: number;
  rank: number;
};

// Ranks by cumulative fixed points across every CORRECT/WRONG/TIMEOUT
// attempt -- summed from cube_attempts.points_delta, grouped by
// participant. Shared between the presenter and participant polling
// routes so both compute the same ranking the same way. Same structure
// as devils-plan's buildDevilsPlanStandings.
export async function buildCubeStandings(
  admin: ReturnType<typeof createAdminClient>,
  runId: string,
  participants: { id: string; nickname: string }[],
): Promise<CubeStanding[]> {
  const { data: attempts } = await admin
    .from("cube_attempts")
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
