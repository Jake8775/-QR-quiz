import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";
import { assignRanks } from "@/lib/standings";

export type BaseballStanding = { nickname: string; roundWins: number; rank: number };

// Ranks by cumulative round wins -- counted from baseball_round_results,
// grouped by winner_participant_id. Was previously duplicated nearly
// verbatim in both status/route.ts (presenter) and state/route.ts
// (participant); pulled into one shared function here so both compute
// the same ranking the same way, same structure as devils-plan/cube's
// build*Standings.
export async function buildBaseballFinalStandings(
  admin: ReturnType<typeof createAdminClient>,
  runId: string,
  participants: { id: string; nickname: string }[],
): Promise<BaseballStanding[]> {
  const { data: roundResults } = await admin
    .from("baseball_round_results")
    .select("winner_participant_id")
    .eq("run_id", runId);

  const wins = new Map<string, number>();
  for (const p of participants) wins.set(p.id, 0);
  for (const r of roundResults ?? []) {
    if (!r.winner_participant_id) continue;
    wins.set(r.winner_participant_id, (wins.get(r.winner_participant_id) ?? 0) + 1);
  }

  const sorted = participants
    .map((p) => ({ nickname: p.nickname, roundWins: wins.get(p.id) ?? 0 }))
    .sort((a, b) => b.roundWins - a.roundWins);
  return assignRanks(sorted, (s) => s.roundWins);
}
