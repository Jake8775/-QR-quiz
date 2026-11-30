import "server-only";

export type Operator = "+" | "-" | "*" | "/";
export type Term = { operator: Operator; number: number };
export type AnswerCombo = {
  displayExpression: string;
  cellIndexOptions: [number, number, number][];
};
export type GeneratedRound = {
  terms: Term[];
  targetNumber: number;
  answerCombinations: AnswerCombo[];
};

const OPERATORS: Operator[] = ["+", "-", "*", "/"];
const MAX_GENERATE_ATTEMPTS = 500;

function randomInt(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}

function generateTerms(): Term[] {
  return Array.from({ length: 9 }, () => ({
    operator: OPERATORS[randomInt(0, OPERATORS.length - 1)],
    number: randomInt(1, 15),
  }));
}

function applyOperator(left: number, op: Operator, right: number): number {
  switch (op) {
    case "+":
      return left + right;
    case "-":
      return left - right;
    case "*":
      return left * right;
    case "/":
      return right === 0 ? NaN : left / right;
  }
}

// The first cell in a combo contributes only its number (its own
// operator is discarded, matching the VBA original where the leading
// term never carries a +/-/×/÷ prefix) -- left-to-right evaluation, no
// operator precedence, exactly like the Excel formula string it mirrors.
export function buildExpression(terms: Term[], cellIndices: [number, number, number]): string {
  const [i, j, k] = cellIndices;
  return `${terms[i].number}${terms[j].operator}${terms[j].number}${terms[k].operator}${terms[k].number}`;
}

function evaluateExpression(terms: Term[], cellIndices: [number, number, number]): number {
  const [i, j, k] = cellIndices;
  const afterJ = applyOperator(terms[i].number, terms[j].operator, terms[j].number);
  return applyOperator(afterJ, terms[k].operator, terms[k].number);
}

type Combo = { cellIndices: [number, number, number]; value: number; expr: string };

function evaluateAllCombos(terms: Term[]): Combo[] {
  const combos: Combo[] = [];
  for (let i = 0; i < 9; i++) {
    for (let j = 0; j < 9; j++) {
      if (j === i) continue;
      for (let k = 0; k < 9; k++) {
        if (k === i || k === j) continue;
        const cellIndices: [number, number, number] = [i, j, k];
        const value = evaluateExpression(terms, cellIndices);
        const expr = buildExpression(terms, cellIndices);
        combos.push({ cellIndices, value, expr });
      }
    }
  }
  return combos;
}

// Mode (most frequent value) across all 504 combos, excluding NaN
// (division by zero). Ties keep whichever value was discovered first --
// a documented simplification of Excel's undocumented tie-breaking
// behavior for WorksheetFunction.Mode.
function findTargetNumber(combos: Combo[]): number | null {
  const counts = new Map<number, number>();
  const firstSeenOrder: number[] = [];
  for (const c of combos) {
    if (!Number.isFinite(c.value)) continue;
    if (!counts.has(c.value)) firstSeenOrder.push(c.value);
    counts.set(c.value, (counts.get(c.value) ?? 0) + 1);
  }
  let best: number | null = null;
  let bestCount = 0;
  for (const value of firstSeenOrder) {
    const count = counts.get(value)!;
    if (count > bestCount) {
      bestCount = count;
      best = value;
    }
  }
  if (best === null) return null;
  if (!Number.isInteger(best)) return null;
  if (Math.abs(best) > 20) return null;
  return best;
}

// Combos sharing the same displayExpression (same 3 numbers + 2
// operators, regardless of which cells happened to produce it) collapse
// into a single AnswerCombo -- the de-dup rule confirmed with the user.
function extractAnswerCombinations(combos: Combo[], target: number): AnswerCombo[] {
  const byExpr = new Map<string, [number, number, number][]>();
  for (const c of combos) {
    if (c.value !== target) continue;
    const existing = byExpr.get(c.expr);
    if (existing) {
      existing.push(c.cellIndices);
    } else {
      byExpr.set(c.expr, [c.cellIndices]);
    }
  }
  return [...byExpr.entries()].map(([displayExpression, cellIndexOptions]) => ({
    displayExpression,
    cellIndexOptions,
  }));
}

// Pure, DB-free computation -- generates 9 terms, evaluates all 504
// ordered triples (9P3), and retries from scratch (matching the VBA
// `GoTo Retry`) until the mode is an integer within [-20, 20] with at
// least one answer combination. Called both by the room-setup
// "새로고침" action (no DB writes) and, implicitly, documents the exact
// rule the presenter's preview matches.
export function generateValidRound(): GeneratedRound {
  for (let attempt = 0; attempt < MAX_GENERATE_ATTEMPTS; attempt++) {
    const terms = generateTerms();
    const combos = evaluateAllCombos(terms);
    const target = findTargetNumber(combos);
    if (target === null) continue;

    const answerCombinations = extractAnswerCombinations(combos, target);
    if (answerCombinations.length === 0) continue;

    return { terms, targetNumber: target, answerCombinations };
  }
  throw new Error("문제 생성에 실패했습니다. 다시 시도해주세요");
}
