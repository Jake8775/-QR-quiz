import type { Block, Operator } from "./generateRound";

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

// Client-side live preview of the horizontal expression as blocks are
// stacked, using the ×÷ display symbols (unlike generateRound's
// server-only buildExpression, which stays ASCII for storage/matching
// and can't be imported into a client component). This file has no
// "server-only" guard, so the participant's attempt banner can import
// it directly to show "탑으로 쌓는 동시에 가로 수식도 같이 보여주기" (R:
// 계산 혼동을 막기 위해 블록을 쌓을 때마다 실시간 가로 수식 문자열을 함께
// 표시) without duplicating the leader-drops-its-operator rule by hand.
export function buildLiveExpression(blocks: Block[], blockIndices: number[]): string {
  return blockIndices
    .map((index, position) => {
      const block = blocks[index];
      return position === 0 ? `${block.number}` : `${displayOperator(block.operator)}${block.number}`;
    })
    .join("");
}
