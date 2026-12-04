// Shared by baseball/cube/devils-plan's participant clients -- all three
// are "exactly one participant may act right now" structures (seat-
// rotation turn for baseball, first-come-first-served claim for cube/
// devils-plan), so whoever is NOT that one person needs to visually know
// they're waiting. NORMAL/TEAM/GROUP have no such structure (everyone
// submits simultaneously) and don't use this.
export type AttemptBackgroundState = "my-turn" | "idle" | "waiting";

export function getAttemptBackgroundState(params: {
  isMyTurn: boolean;
  roundStatus: string;
  openStatusValue: string;
}): AttemptBackgroundState {
  // isMyTurn decides "my-turn" outright, regardless of which status
  // value the holder-state goes by per game (CLAIMED for devils-plan/
  // cube, TURN_ACTIVE for baseball) -- openStatusValue only tells apart
  // "nobody holds it yet" (idle) from "someone else holds it, or the
  // round/game has ended" (waiting).
  if (params.isMyTurn) return "my-turn";
  if (params.roundStatus === params.openStatusValue) return "idle";
  return "waiting";
}

// amber-50 stays close enough to white that the existing text-zinc-900/
// 500/400 content tuned for a white background keeps its contrast --
// the "this is my turn" signal comes from the thick, saturated top
// border instead of the fill color, so visibility doesn't require
// darkening the background (which would fight that text).
export const ATTEMPT_BACKGROUND_CLASS: Record<AttemptBackgroundState, string> = {
  "my-turn": "bg-amber-50 border-t-8 border-amber-500",
  idle: "bg-zinc-50",
  waiting: "bg-zinc-200",
};
