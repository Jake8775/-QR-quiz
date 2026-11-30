import "server-only";

// Shared margin added to every turn/claim deadline computed server-side
// across the three MATH_GAME sub-games (baseball turnAssignment.ts,
// devils-plan claim/route.ts, cube claim/route.ts).
//
// Why this exists: the presenter's own screen reflects a new
// turn/claim instantly (it awaits its own poll right after the
// triggering action), but every participant only learns about it on
// their next polling tick -- up to POLL_INTERVAL_MS away (2.5s as of
// this writing). Since the deadline itself (`turn_expires_at` /
// `claim_expires_at`) is an absolute server timestamp set the moment
// the turn starts, a participant who only sees the new state 2s late
// already has 2s less to act than the presenter-configured time limit
// nominally promises them (R: 참가자는 항상 약 2초 손해를 본다).
//
// Adding this margin to every deadline computation means every
// participant still gets at least the full nominal time limit to act,
// regardless of how late their screen catches up -- the presenter (and
// any quick-polling participant) just sees a few harmless bonus
// seconds on the countdown instead. Kept as a single named constant
// (not hardcoded inline) because the right value depends on real
// network/Supabase-plan latency, which can change -- see each call
// site for how it's applied.
export const PARTICIPANT_LATENCY_MARGIN_SECONDS = 2;
