import type { QuizMode } from "@/types/database.types";

// Single source of truth for how the 5 DB-level quizzes.mode values map
// onto the 3 presenter-facing top-level categories (R: 진행자출제전/
// 참가자출제전/두뇌게임 3개로 운영). quizzes.mode itself is NOT changed --
// merging it into 3 enum values would touch every `mode === "X"` branch
// across the codebase. This grouping is purely a UI-layer concern.
export type TopLevelGameType = "PRESENTER_AUTHORED" | "PARTICIPANT_AUTHORED" | "BRAIN_GAME";

export const TOP_LEVEL_MODES: Record<TopLevelGameType, QuizMode[]> = {
  PRESENTER_AUTHORED: ["NORMAL", "TEAM"],
  PARTICIPANT_AUTHORED: ["SOLO", "GROUP"],
  BRAIN_GAME: ["MATH_GAME"],
};

export const TOP_LEVEL_LABEL: Record<TopLevelGameType, string> = {
  PRESENTER_AUTHORED: "진행자 출제전",
  PARTICIPANT_AUTHORED: "참가자 출제전",
  BRAIN_GAME: "두뇌 게임",
};

export const TOP_LEVEL_ORDER: TopLevelGameType[] = [
  "PRESENTER_AUTHORED",
  "PARTICIPANT_AUTHORED",
  "BRAIN_GAME",
];

export function topLevelGameTypeOf(mode: QuizMode): TopLevelGameType {
  if (mode === "NORMAL" || mode === "TEAM") return "PRESENTER_AUTHORED";
  if (mode === "SOLO" || mode === "GROUP") return "PARTICIPANT_AUTHORED";
  return "BRAIN_GAME";
}

// NORMAL/TEAM and SOLO/GROUP: whether the quiz is the "team" side of its
// own category. MATH_GAME's team-ness lives in a separate column
// (quizzes.math_game_team_mode) since mode itself can't carry a second
// axis -- callers with that value available should check it directly
// instead of calling this for MATH_GAME quizzes.
export function isTeamMode(mode: QuizMode): boolean {
  return mode === "TEAM" || mode === "GROUP";
}
