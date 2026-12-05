import "server-only";
import type { Block } from "./generateRound";
import { buildExpression } from "./generateRound";

export { buildExpression };

// Validates that a submitted block-index selection is well-formed
// before it's ever turned into an expression string -- layerCount
// distinct indices, each within the candidate pool. Generalizes
// devils-plan's fixed "3 distinct indices in 0..8" to a variable
// layerCount/poolSize. Separate from the zod schema in
// validation/mathTowerGame.ts so this module stays a pure function
// with no zod dependency.
export function isValidBlockSelection(
  blockIndices: number[],
  layerCount: number,
  poolSize: number,
): blockIndices is number[] {
  if (blockIndices.length !== layerCount) return false;
  if (!blockIndices.every((n) => Number.isInteger(n) && n >= 0 && n < poolSize)) return false;
  return new Set(blockIndices).size === layerCount;
}

export function expressionFor(blocks: Block[], blockIndices: number[]): string {
  return buildExpression(blocks, blockIndices);
}
