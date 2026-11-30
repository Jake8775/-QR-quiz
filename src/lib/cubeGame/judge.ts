import "server-only";

// Validates a submitted guess before it's ever compared against
// cube_round_secrets.correct_answer -- a non-negative integer, same
// "well-formed before it reaches the DB" role as devils-plan's
// isValidCellSelection, just for a single number instead of 3 cell
// indices.
export function isValidGuess(value: number): boolean {
  return Number.isInteger(value) && value >= 0;
}
