import "server-only";

export type Operator = "+" | "-" | "*" | "/";
export type Block = { operator: Operator; number: number };
export type AnswerCombo = {
  displayExpression: string;
  blockIndexOptions: number[][];
};
export type GeneratedRound = {
  layerCount: number;
  blocks: Block[];
  targetNumber: number;
  answerCombinations: AnswerCombo[];
};

const OPERATORS: Operator[] = ["+", "-", "*", "/"];
const MAX_GENERATE_ATTEMPTS = 500;

function randomInt(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}

// Benchmark-confirmed design parameter (see docs/brain-game-rules.md) --
// node count in the permutation DFS below depends only on (layerCount,
// candidateBlockCount), never on the +-/x/÷ mix, so this is a pure
// game-difficulty knob, not a performance knob.
export function candidateBlockCount(layerCount: number): number {
  return 2 * layerCount + 2;
}

// Operators are drawn fully uniformly at random (+-x/÷ each 25%), same
// as devils-plan -- an earlier version capped x/÷ block count to
// Math.ceil(layerCount/3) to make difficulty scale with layer count,
// but that suppressed x/÷ far more than intended: at layerCount=3 only
// 1 of 8 pool blocks could be x/÷, so answer combos containing a x/÷
// block dropped to ~18% (vs. devils-plan's ~54% at its fixed K=3/C=9).
// Removed entirely rather than re-tuned -- the user's expectation is
// operator variety comparable to devils-plan at every layer count, not
// a deliberately arithmetic-poor early game.
function generateBlocks(layerCount: number): Block[] {
  const poolSize = candidateBlockCount(layerCount);
  return Array.from({ length: poolSize }, () => ({
    operator: OPERATORS[randomInt(0, OPERATORS.length - 1)],
    number: randomInt(1, 15),
  }));
}

// The topmost (first-selected) block contributes only its number (its
// own operator is discarded) -- same rationale as devils-plan's leading
// cell: a leading x/÷ would make the expression ill-formed.
export function buildExpression(blocks: Block[], blockIndices: number[]): string {
  return blockIndices
    .map((index, position) => {
      const block = blocks[index];
      return position === 0 ? `${block.number}` : `${block.operator}${block.number}`;
    })
    .join("");
}

// Numeric operator codes for the hot DFS loops below (0=+ 1=- 2=* 3=/)
// -- avoids per-node object/string property lookups, which matters at
// layerCount=7 where the DFS visits up to nPk(16,7) = 57,657,600 nodes
// (benchmark-confirmed, see docs/brain-game-rules.md). Encoding once
// per generation attempt (candidateBlockCount(layerCount) <= 16 blocks)
// is negligible next to the DFS itself.
function encodeOperators(blocks: Block[]): Uint8Array {
  return Uint8Array.from(blocks, (b) =>
    b.operator === "+" ? 0 : b.operator === "-" ? 1 : b.operator === "*" ? 2 : 3,
  );
}

// Standard operator precedence (x÷ before +-), generalized to N blocks
// via a single running-chain scan equivalent to devils-plan's 3-term
// (i,j,k) special-case branch for layerCount=3 (regression-tested
// against it numerically) -- devils-plan's trick ("only special-case
// when term_j is +/- and term_k is x/÷") does not generalize past 3
// terms, since an x/÷ chain can start and restart at any position in an
// N-term expression, so this uses the general "flushed-sum + chain"
// accumulator instead. Passed as (opCodes, numbers, poolSize) rather
// than Block[] so both DFS passes below can inline it without touching
// Block objects on every node.
function evaluateViaChain(
  opCodes: Uint8Array,
  numbers: ArrayLike<number>,
  blockIndices: ArrayLike<number>,
  layerCount: number,
): number {
  let flushed = 0;
  let chain = numbers[blockIndices[0]];
  for (let t = 1; t < layerCount; t++) {
    const index = blockIndices[t];
    const op = opCodes[index];
    const number = numbers[index];
    if (op === 0) {
      flushed += chain;
      chain = number;
    } else if (op === 1) {
      flushed += chain;
      chain = -number;
    } else if (op === 2) {
      chain *= number;
    } else {
      chain = number === 0 ? NaN : chain / number;
    }
  }
  return flushed + chain;
}

// Shared permutation DFS skeleton (used blocks tracked via a reusable
// Uint8Array, indices via a reusable Int32Array) -- `onLeaf` is called
// once per full-depth permutation with the live (reused, not copied)
// indices buffer, matching nPk(poolSize, layerCount) nodes.
function dfsPermutations(
  poolSize: number,
  layerCount: number,
  onLeaf: (indices: Int32Array) => void,
): void {
  const used = new Uint8Array(poolSize);
  const indices = new Int32Array(layerCount);

  function dfs(depth: number) {
    if (depth === layerCount) {
      onLeaf(indices);
      return;
    }
    for (let i = 0; i < poolSize; i++) {
      if (used[i]) continue;
      used[i] = 1;
      indices[depth] = i;
      dfs(depth + 1);
      used[i] = 0;
    }
  }
  dfs(0);
}

// Pass 1: find the mode (most frequent value) across all nPk
// permutations WITHOUT materializing a combo object per node -- at
// layerCount=7/poolSize=16 that's 57.6M nodes, and allocating an
// object+array+string per node there exhausts the heap (confirmed by
// benchmark). Frequencies are tallied into a bounded Int32Array bucket
// instead of a Map, keyed by value+bound. Same documented tie-breaking
// simplification as devils-plan: ties keep whichever value was
// discovered first. The integer-range bound generalizes devils-plan's
// fixed |value| <= 20 (tuned for layerCount=3) to scale with layerCount,
// since reachable values spread out as more blocks combine.
function findTargetNumber(
  opCodes: Uint8Array,
  numbers: ArrayLike<number>,
  poolSize: number,
  layerCount: number,
): number | null {
  const bound = 10 * layerCount;
  const bucketSize = 2 * bound + 1;
  const counts = new Int32Array(bucketSize);
  const firstSeenOrder: number[] = [];
  const seen = new Uint8Array(bucketSize);

  dfsPermutations(poolSize, layerCount, (indices) => {
    const value = evaluateViaChain(opCodes, numbers, indices, layerCount);
    if (!Number.isInteger(value) || value < -bound || value > bound) return;
    const bucketIndex = value + bound;
    if (!seen[bucketIndex]) {
      seen[bucketIndex] = 1;
      firstSeenOrder.push(value);
    }
    counts[bucketIndex] += 1;
  });

  let best: number | null = null;
  let bestCount = 0;
  for (const value of firstSeenOrder) {
    const count = counts[value + bound];
    if (count > bestCount) {
      bestCount = count;
      best = value;
    }
  }
  return best;
}

type Combo = { blockIndices: number[]; expr: string };

// Pass 2: re-run the same DFS (now that the target is known) and only
// materialize a Combo for permutations that actually hit it -- the
// match count is always small relative to nPk (hundreds, not millions),
// so object/string allocation here is cheap.
function collectMatchingCombos(
  blocks: Block[],
  opCodes: Uint8Array,
  numbers: ArrayLike<number>,
  poolSize: number,
  layerCount: number,
  target: number,
): Combo[] {
  const matches: Combo[] = [];
  dfsPermutations(poolSize, layerCount, (indices) => {
    const value = evaluateViaChain(opCodes, numbers, indices, layerCount);
    if (value !== target) return;
    const blockIndices = Array.from(indices);
    matches.push({ blockIndices, expr: buildExpression(blocks, blockIndices) });
  });
  return matches;
}

// Canonical signature for Stage 2 below -- generalizes devils-plan's
// segment-based signature (see its generateRound.ts for the full
// rationale) to N blocks instead of a fixed 3. Splits the chain into
// +/- -delimited segments, and within each segment tracks multiplied
// numbers and divided numbers as two SEPARATE sorted multisets (÷ isn't
// commutative, so "6/3" and "3/6" must stay distinct, but a chain of
// only */÷ equals (product of numerators)/(product of denominators)
// regardless of application order, so "6*5-7" and "5*6-7", or
// "8*4/2" and "8/2*4", correctly merge into one answer -- R: 6x5-7이랑
// 5x6-7이 개별정답으로 인정되는 버그). The leading block's own operator is
// still always treated as "+" (its real stored operator is hidden from
// display by buildExpression).
function canonicalSignature(blocks: Block[], blockIndices: number[]): string {
  const segments: { sign: "+" | "-"; numerator: number[]; denominator: number[] }[] = [];
  let current: { sign: "+" | "-"; numerator: number[]; denominator: number[] } = {
    sign: "+",
    numerator: [blocks[blockIndices[0]].number],
    denominator: [],
  };
  for (let p = 1; p < blockIndices.length; p++) {
    const block = blocks[blockIndices[p]];
    if (block.operator === "+" || block.operator === "-") {
      segments.push(current);
      current = { sign: block.operator, numerator: [block.number], denominator: [] };
    } else if (block.operator === "*") {
      current.numerator.push(block.number);
    } else {
      current.denominator.push(block.number);
    }
  }
  segments.push(current);

  const segmentTokens = segments.map(
    (seg) =>
      `${seg.sign}${seg.numerator.slice().sort((a, b) => a - b).join(",")}/${seg.denominator
        .slice()
        .sort((a, b) => a - b)
        .join(",")}`,
  );
  return segmentTokens.sort().join("|");
}

// Two-stage grouping, generalizing devils-plan's physical-cell-set ->
// canonical-signature pipeline to N blocks (see devils-plan's
// generateRound.ts for the full rationale, unchanged here beyond
// fixed-3 -> variable-K). Operates only on the (small) matches array
// from Pass 2 above.
function extractAnswerCombinations(blocks: Block[], matches: Combo[]): AnswerCombo[] {
  const byPhysicalKey = new Map<
    string,
    {
      representativeExpr: string;
      representativeBlockIndices: number[];
      blockIndexOptions: number[][];
    }
  >();

  for (const c of matches) {
    const physicalKey = c.blockIndices.slice().sort((a, b) => a - b).join(":");

    const existing = byPhysicalKey.get(physicalKey);
    if (!existing) {
      byPhysicalKey.set(physicalKey, {
        representativeExpr: c.expr,
        representativeBlockIndices: c.blockIndices,
        blockIndexOptions: [c.blockIndices],
      });
      continue;
    }
    existing.blockIndexOptions.push(c.blockIndices);
  }

  const bySignature = new Map<string, AnswerCombo>();
  for (const group of byPhysicalKey.values()) {
    const signature = canonicalSignature(blocks, group.representativeBlockIndices);
    const existing = bySignature.get(signature);
    if (existing) {
      existing.blockIndexOptions.push(...group.blockIndexOptions);
    } else {
      bySignature.set(signature, {
        displayExpression: group.representativeExpr,
        blockIndexOptions: [...group.blockIndexOptions],
      });
    }
  }

  return [...bySignature.values()];
}

// Pure, DB-free computation -- generates candidateBlockCount(layerCount)
// blocks, evaluates all nPk ordered k-permutations in two passes (count
// -> collect-matches-only, see above; this is what keeps even
// layerCount=7 within a few seconds instead of exhausting the heap),
// and retries from scratch until the mode is an integer within range
// with at least one answer combination. layerCount must already be
// validated by the caller -- this function does not re-check it. The
// DB/schema ceiling is 7 (benchmark-confirmed, see
// docs/brain-game-rules.md), but the app-level UI/zod ceiling is 5 (R:
// 최대층수는 5층까지면 충분, 7층까지는 과함) -- 6/7 remain reachable only
// by relaxing validation/mathTowerGame.ts and
// MathTowerRoomSetupForm.tsx, not by touching this function or the DB
// CHECK constraint.
export function generateValidRound(layerCount: number): GeneratedRound {
  for (let attempt = 0; attempt < MAX_GENERATE_ATTEMPTS; attempt++) {
    const blocks = generateBlocks(layerCount);
    const poolSize = blocks.length;
    const opCodes = encodeOperators(blocks);
    const numbers = Int32Array.from(blocks, (b) => b.number);

    const target = findTargetNumber(opCodes, numbers, poolSize, layerCount);
    if (target === null) continue;

    const matches = collectMatchingCombos(blocks, opCodes, numbers, poolSize, layerCount, target);
    const answerCombinations = extractAnswerCombinations(blocks, matches);
    if (answerCombinations.length === 0) continue;

    return { layerCount, blocks, targetNumber: target, answerCombinations };
  }
  throw new Error("문제 생성에 실패했습니다. 다시 시도해주세요");
}
