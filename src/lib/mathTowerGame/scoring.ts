import "server-only";

// Same linear-interpolation formula as src/lib/scoring.ts's
// computeAwardedPoints, reimplemented here because that function is
// coupled to the quiz-mode schema (run_question_states.opened_at/
// closes_at) -- math_tower is the first brain game to need
// speed-scaled (not fixed) correct-answer points, so there is no
// existing brain-game-schema version to reuse. maxPoints is the
// presenter's correctPoints setting; minPoints is the 50% floor at the
// deadline (R: 가점의 100%~50% 선형 감소), computed by the caller as
// Math.round(maxPoints * 0.5), not baked in here, so this function
// stays a pure, game-agnostic formula like its sibling.
export function computeMathTowerAwardedPoints(
  submittedAt: Date,
  roundOpenedAt: Date,
  timeLimitSeconds: number,
  maxPoints: number,
  minPoints: number,
): number {
  const responseSeconds = (submittedAt.getTime() - roundOpenedAt.getTime()) / 1000;
  if (responseSeconds < 0.5) return maxPoints;
  if (maxPoints === minPoints) return maxPoints;
  const ratio = Math.min(1, responseSeconds / timeLimitSeconds);
  return Math.max(minPoints, Math.round(maxPoints - (maxPoints - minPoints) * ratio));
}
