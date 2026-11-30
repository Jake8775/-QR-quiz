import "server-only";
import { PARTICIPANT_LATENCY_MARGIN_SECONDS } from "@/lib/mathGameTiming";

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
//
// turn_expires_at gets PARTICIPANT_LATENCY_MARGIN_SECONDS added on top
// of the presenter-configured timeLimitSeconds (R: 참가자 화면이 진행자보다
// 약 2초 늦게 새 턴을 보게 되므로, 그 지연만큼 매번 여유를 더 줘야
// 설정된 제한시간을 실제로 온전히 누릴 수 있음) -- the deadline is what
// actually gets enforced server-side, so this is where the margin has
// to live, not just in client-side display math.
export function buildActiveTurnFields(
  participantId: string | null,
  timeLimitSeconds: number,
): ActiveTurnFields {
  const now = new Date();
  const expiresAt = new Date(
    now.getTime() + (timeLimitSeconds + PARTICIPANT_LATENCY_MARGIN_SECONDS) * 1000,
  );
  return {
    current_turn_participant_id: participantId,
    round_status: "TURN_ACTIVE",
    turn_claimed_at: now.toISOString(),
    turn_expires_at: expiresAt.toISOString(),
  };
}
