import "server-only";

export type ActiveTurnFields = {
  current_turn_participant_id: string | null;
  round_status: "TURN_ACTIVE";
  turn_claimed_at: string;
  turn_expires_at: string;
};

// Every point that hands the turn to a participant -- game start
// (startBaseballRun), a correct/incorrect guess (guess/route.ts),
// a presenter force-pass (force-pass/route.ts), and a timeout
// (resolveExpiredTurn) -- now starts that turn straight in TURN_ACTIVE
// with the deadline already running, instead of parking it in the
// removed WAITING_TURN state that waited for a separate "정답시도?"
// click. This is the one place that builds those fields, so all four
// call sites stay in sync.
export function buildActiveTurnFields(
  participantId: string | null,
  timeLimitSeconds: number,
): ActiveTurnFields {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + timeLimitSeconds * 1000);
  return {
    current_turn_participant_id: participantId,
    round_status: "TURN_ACTIVE",
    turn_claimed_at: now.toISOString(),
    turn_expires_at: expiresAt.toISOString(),
  };
}
