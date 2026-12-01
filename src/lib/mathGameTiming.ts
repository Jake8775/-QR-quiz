import "server-only";

// Margin added to a deadline when the server itself assigns the turn
// without the affected participant having asked for it -- currently
// only baseball's turnAssignment.ts (see buildActiveTurnFields).
//
// Why this exists: when a turn is handed to someone automatically
// (game start, the previous guess passing, a timeout, a presenter
// force-pass), the presenter's own screen reflects it instantly (it
// awaits its own poll right after the triggering action), but the
// NEW holder only learns about it on their next polling tick -- up to
// POLL_INTERVAL_MS away (2.5s as of this writing). Since the deadline
// itself (`turn_expires_at`) is an absolute server timestamp set the
// moment the turn starts, a participant who only sees it 2s late
// already has 2s less to act than the presenter-configured time limit
// nominally promises them (R: 참가자는 항상 약 2초 손해를 본다).
//
// Devils-plan's claim_expires_at and cube's claim_expires_at do NOT
// use this margin, deliberately: both start only when the participant
// themselves clicks "정답시도?", and that click's own handler awaits
// its own poll before returning (see runActionThenPoll) -- so the
// person whose deadline just started always sees it immediately,
// the same way the presenter does for baseball. There's no "found out
// late" window to compensate for in those two games.
//
// Kept as a single named constant (not hardcoded inline) because the
// right value depends on real network/Supabase-plan latency, which can
// change -- see turnAssignment.ts for how it's applied.
export const PARTICIPANT_LATENCY_MARGIN_SECONDS = 2;
