import { randomInt } from "crypto";

// Fisher-Yates using crypto.randomInt, consistent with this codebase's
// style elsewhere (joinCode.ts, group PIN generation) -- cryptographic
// unpredictability isn't actually required here, just a plain shuffle.
// Extracted out of groupMode/startRun.ts so baseballGame/startRun.ts can
// reuse the exact same algorithm for its team-interleaved seat order
// without baseballGame depending on groupMode's internals.
export function shuffle<T>(items: T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
