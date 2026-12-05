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

// Canonical signature for Stage 2 below: the leading cell's own
// operator is ALWAYS dropped/hidden from the display (buildExpression
// never writes it), so for the purpose of recognizing "just reordered"
// duplicates, the leading slot's real operator is irrelevant and is
// normalized to a fixed "+" marker -- only its number matters. The two
// non-leading slots keep their real stored operators (they ARE shown).
// Sorting the three resulting tokens makes the signature independent of
// which slot ended up leading. This is what catches the case the user
// flagged that cell-index-based grouping structurally cannot: "2+6+1"
// and "6+1+2" can come from two DIFFERENT physical "2" cells (one
// stored as ×2, hidden because it's leading in the first; one stored as
// +2, shown because it's non-leading in the second) -- different cell
// indices, so Stage 1 (which only merges literally-the-same 3 cells)
// never sees them as related, but they are the same answer by the
// user's rule (순서만 바꿔서 같은 정답이 되는 경우는 복수정답 허용 안 함,
// regardless of which physical cell happened to hold which number).
function canonicalSignature(terms: Term[], cellIndices: [number, number, number]): string {
  const [i, j, k] = cellIndices;
  const tokens = [
    `+${terms[i].number}`,
    `${terms[j].operator}${terms[j].number}`,
    `${terms[k].operator}${terms[k].number}`,
  ];
  return tokens.sort().join("|");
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
