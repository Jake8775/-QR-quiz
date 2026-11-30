import "server-only";
import type { Term } from "./generateRound";
import { buildExpression } from "./generateRound";

export { buildExpression };

// Validates that a submitted [i,j,k] selection is well-formed before
// it's ever turned into an expression string -- 3 distinct indices in
// range 0..8. Separate from the zod schema in validation/devilsPlan.ts
// so this module stays a pure function with no zod dependency.
export function isValidCellSelection(cellIndices: number[]): cellIndices is [number, number, number] {
  if (cellIndices.length !== 3) return false;
  if (!cellIndices.every((n) => Number.isInteger(n) && n >= 0 && n <= 8)) return false;
  return new Set(cellIndices).size === 3;
}

export function expressionFor(terms: Term[], cellIndices: [number, number, number]): string {
  return buildExpression(terms, cellIndices);
}
