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
// term never carries a +/-/×/÷ prefix).
export function buildExpression(terms: Term[], cellIndices: [number, number, number]): string {
  const [i, j, k] = cellIndices;
  return `${terms[i].number}${terms[j].operator}${terms[j].number}${terms[k].operator}${terms[k].number}`;
}

const isMultiplicative = (op: Operator) => op === "*" || op === "/";

// Standard math operator precedence (×÷ before +-), not left-to-right
// evaluation -- R: "곱하기/나누기를 먼저 계산"하는 일반 수학 규칙. The only
// case this differs from plain left-to-right is num_i op_j (num_j op_k
// num_k) where op_j is +/- and op_k is ×/÷ (e.g. 11+15÷5): every other
// operator combination (both +/-, both ×/÷, or op_j ×/÷ with op_k +/-)
// evaluates the same either way.
function evaluateExpression(terms: Term[], cellIndices: [number, number, number]): number {
  const [i, j, k] = cellIndices;
  if (!isMultiplicative(terms[j].operator) && isMultiplicative(terms[k].operator)) {
    const jk = applyOperator(terms[j].number, terms[k].operator, terms[k].number);
    return applyOperator(terms[i].number, terms[j].operator, jk);
  }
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

// Canonical signature for Stage 2 below -- two expressions are "the same
// answer" if they're algebraically equal under +/- commutativity (segment
// order doesn't matter) AND */÷ commutativity WITHIN a segment (e.g.
// "6*5-7" and "5*6-7" are both "(6×5)-7" -- R: 6x5-7이랑 5x6-7이
// 개별정답으로 인정되는 버그). ÷ is NOT commutative (6/3 != 3/6), so a
// segment's multiplied numbers and divided numbers are tracked as two
// SEPARATE sorted multisets, not pooled together -- this also correctly
// merges chain-reassociations like "8*4/2" and "8/2*4" (same value: both
// are 4*8/2), which is mathematically sound since a chain of only */÷
// equals (product of all numerator terms) / (product of all denominator
// terms) regardless of application order.
//
// This generalizes the old leading-cell-only version (which merely
// dropped the leading slot's operator to a fixed "+" and sorted 3 fixed
// tokens) -- that version only caught "which cell is leading" swaps, not
// "which operand is on which side of a commutative operator" swaps. The
// leading cell's own operator is still always treated as "+" here (its
// real stored operator is discarded/hidden from display by
// buildExpression, matching the old rationale), since whichever cell the
// player clicks first never shows its own operator.
function splitIntoSegments(
  terms: Term[],
  cellIndices: readonly number[],
): { sign: "+" | "-"; numerator: number[]; denominator: number[] }[] {
  const segments: { sign: "+" | "-"; numerator: number[]; denominator: number[] }[] = [];
  let current: { sign: "+" | "-"; numerator: number[]; denominator: number[] } = {
    sign: "+",
    numerator: [terms[cellIndices[0]].number],
    denominator: [],
  };
  for (let p = 1; p < cellIndices.length; p++) {
    const term = terms[cellIndices[p]];
    if (term.operator === "+" || term.operator === "-") {
      segments.push(current);
      current = { sign: term.operator, numerator: [term.number], denominator: [] };
    } else if (term.operator === "*") {
      current.numerator.push(term.number);
    } else {
      current.denominator.push(term.number);
    }
  }
  segments.push(current);
  return segments;
}

function canonicalSignature(terms: Term[], cellIndices: [number, number, number]): string {
  const segments = splitIntoSegments(terms, cellIndices);
  const segmentTokens = segments.map(
    (seg) =>
      `${seg.sign}${seg.numerator.slice().sort((a, b) => a - b).join(",")}/${seg.denominator
        .slice()
        .sort((a, b) => a - b)
        .join(",")}`,
  );
  return segmentTokens.sort().join("|");
}

// Two-stage grouping:
// Stage 1 -- physical cell-set normalization: group by the fully
// sorted triple of cell indices (order-independent). evaluateAllCombos
// iterates (i,j,k) with i ascending, then j, then k, so for a given
// sorted triple the first combo encountered that hits target is always
// the same one for the same `terms` input -- that's used as the
// representative expr/cellIndices, and every combo's cellIndices in
// the group (every valid ordering of these exact 3 cells that hits
// target) is kept as a cellIndexOption so the submit route still
// accepts any of them. This step MUST run before Stage 2: computing a
// canonical signature per-combo instead of per-group would wrongly
// treat two leading-choice variants of the very same 3 physical cells
// as different answers whenever their real (non-leading-dropped)
// operators differ, since which operator gets hidden depends on which
// cell is leading.
// Stage 2 -- re-group stage 1's results by canonicalSignature (see
// above) computed once from each group's single representative,
// merging cellIndexOptions across different physical cell-sets that
// are structurally the same reordered answer, regardless of whether
// their display strings matched exactly.
function extractAnswerCombinations(
  terms: Term[],
  combos: Combo[],
  target: number,
): AnswerCombo[] {
  const byPhysicalKey = new Map<
    string,
    {
      representativeExpr: string;
      representativeCellIndices: [number, number, number];
      cellIndexOptions: [number, number, number][];
    }
  >();

  for (const c of combos) {
    if (c.value !== target) continue;
    const physicalKey = c.cellIndices.slice().sort((a, b) => a - b).join(":");

    const existing = byPhysicalKey.get(physicalKey);
    if (!existing) {
      byPhysicalKey.set(physicalKey, {
        representativeExpr: c.expr,
        representativeCellIndices: c.cellIndices,
        cellIndexOptions: [c.cellIndices],
      });
      continue;
    }
    existing.cellIndexOptions.push(c.cellIndices);
  }

  const bySignature = new Map<string, AnswerCombo>();
  for (const group of byPhysicalKey.values()) {
    const signature = canonicalSignature(terms, group.representativeCellIndices);
    const existing = bySignature.get(signature);
    if (existing) {
      existing.cellIndexOptions.push(...group.cellIndexOptions);
    } else {
      bySignature.set(signature, {
        displayExpression: group.representativeExpr,
        cellIndexOptions: [...group.cellIndexOptions],
      });
    }
  }

  return [...bySignature.values()];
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

    const answerCombinations = extractAnswerCombinations(terms, combos, target);
    if (answerCombinations.length === 0) continue;

    return { terms, targetNumber: target, answerCombinations };
  }
  throw new Error("문제 생성에 실패했습니다. 다시 시도해주세요");
}
