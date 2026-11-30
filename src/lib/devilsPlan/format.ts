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

// Converts a raw displayExpression string (built from ASCII +-*/, e.g.
// "6+4-6") into the UI-facing symbols used everywhere else (×÷) -- for
// spots that render a stored displayExpression string directly instead
// of going operator-by-operator through displayOperator().
export function formatDisplayExpression(expr: string): string {
  return expr.replace(/\*/g, "×").replace(/\//g, "÷");
}
