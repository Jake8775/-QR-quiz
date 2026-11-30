import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";

// Pure round-robin by seat_number: finds `afterParticipantId`'s seat,
// returns whoever sits in the next seat (wrapping around). Seats are
// assigned once at game start (see startBaseballRun) and never change
// mid-game, so this never needs to re-derive order from joined_at.
export async function nextSeatParticipantId(
  admin: ReturnType<typeof createAdminClient>,
  runId: string,
  afterParticipantId: string,
): Promise<string | null> {
  const { data: seats } = await admin
    .from("participants")
    .select("id, seat_number")
    .eq("run_id", runId)
    .not("seat_number", "is", null)
    .order("seat_number", { ascending: true });
  if (!seats || seats.length === 0) return null;

  const currentIndex = seats.findIndex((s) => s.id === afterParticipantId);
  if (currentIndex === -1) return seats[0].id;
  return seats[(currentIndex + 1) % seats.length].id;
}
