import type { Operator } from "./generateRound";

// Display-only symbols (× ÷) vs the internal +-*/ operator values --
// kept separate so generateRound's expression strings stay ASCII and
// easy to compare/store, while the UI shows the familiar math symbols.
const DISPLAY_SYMBOL: Record<Operator, string> = {
  "+": "+",
  "-": "-",
  "*": "×",
  "/": "÷",
};

export function displayOperator(operator: Operator): string {
  return DISPLAY_SYMBOL[operator];
}
