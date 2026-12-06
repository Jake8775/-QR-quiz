import "server-only";

// Pure TS port of the user's Excel VBA macro for generating a cube
// spatial-reasoning puzzle. Coordinate system: cube[i][j][k] where i,j
// are the base-plane coordinates (0..n-1) and k is the floor/height
// (0..n-1, k=0 is the bottom floor). All three layers below are plain
// 0/1 numbers (not booleans) so they serialize directly into the jsonb
// columns of cube_rounds/the projection views shown to players.

export type CubeMode = "MAX" | "MIN";
export type Grid = number[][]; // n x n grid of 0/1
type Cube = number[][][]; // [i][j][k], 0/1

export type CubeGeneratedRound = {
  frontView: Grid;
  sideView: Grid;
  topView: Grid;
  correctAnswer: number;
};

const MAX_GENERATE_ATTEMPTS = 500;

function shuffle<T>(items: readonly T[]): T[] {
  const arr = items.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const CARDINAL_DIRECTIONS: readonly [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

// 1st floor -- self-avoiding random walk. num_1st is 50% n²×0.5 / 50%
// n²×0.75 (rounded). Each step tries the 4 cardinal directions in
// random order at the current jump distance; if all 4 are blocked
// (out of bounds or already filled), jump grows by 1 and every
// direction is retried from the same current cell. Once jump exceeds
// the grid's own diameter, every direction is guaranteed out of
// bounds forever (a dead end the original macro never has to name
// explicitly on a bounded sheet) -- that's the only case this port
// bails out of the loop early, leaving fewer than num_1st cells filled;
// generateValidRound's own "too trivial" retry is what absorbs any
// resulting degenerate round.
function generateFirstFloor(n: number): Grid {
  const floor: Grid = Array.from({ length: n }, () => new Array(n).fill(0));
  const fillRatio = Math.random() < 0.5 ? 0.5 : 0.75;
  const numFirst = Math.round(n * n * fillRatio);

  let i = Math.floor(Math.random() * n);
  let j = Math.floor(Math.random() * n);
  floor[i][j] = 1;
  let count = 1;
  let jump = 1;
  const maxJump = 2 * n;

  while (count < numFirst) {
    const dirs = shuffle(CARDINAL_DIRECTIONS);
    let moved = false;
    for (const [di, dj] of dirs) {
      const ni = i + di * jump;
      const nj = j + dj * jump;
      if (ni >= 0 && ni < n && nj >= 0 && nj < n && floor[ni][nj] === 0) {
        floor[ni][nj] = 1;
        i = ni;
        j = nj;
        jump = 1;
        count++;
        moved = true;
        break;
      }
    }
    if (moved) continue;
    jump++;
    if (jump > maxJump) break;
  }

  return floor;
}

// 2nd floor and up -- conditional Bernoulli: a cell can only be filled
// if the cell directly beneath it (same i,j, one floor down) is
// filled, and then only with 50% probability.
function generateLayout(n: number): Cube {
  const firstFloor = generateFirstFloor(n);
  const cube: Cube = Array.from({ length: n }, () =>
    Array.from({ length: n }, () => new Array(n).fill(0)),
  );
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      cube[i][j][0] = firstFloor[i][j];
    }
  }
  for (let k = 1; k < n; k++) {
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        if (cube[i][j][k - 1] === 1 && Math.random() > 0.5) {
          cube[i][j][k] = 1;
        }
      }
    }
  }
  return cube;
}

// OR-reduction along each axis: front[j][k] projects along i, side[i][k]
// projects along j, top[i][j] projects along k (height).
export function computeProjections(
  cube: Cube,
  n: number,
): { front: Grid; side: Grid; top: Grid } {
  const front: Grid = Array.from({ length: n }, () => new Array(n).fill(0));
  const side: Grid = Array.from({ length: n }, () => new Array(n).fill(0));
  const top: Grid = Array.from({ length: n }, () => new Array(n).fill(0));

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      for (let k = 0; k < n; k++) {
        if (cube[i][j][k] === 1) {
          front[j][k] = 1;
          side[i][k] = 1;
          top[i][j] = 1;
        }
      }
    }
  }
  return { front, side, top };
}

// Deterministic maximum: overestimate from front (fill every i along
// any (j,k) line the front view marks as occupied), then cut down with
// side (zero every j line whose (i,k) the side view marks empty), then
// cut down with top (zero every k line whose (i,j) the top view marks
// empty). What survives all three passes is the unique largest layout
// consistent with the three silhouettes.
export function computeMaxCount(
  front: Grid,
  side: Grid,
  top: Grid,
  n: number,
): { maxCount: number; maxLayout: Cube } {
  const cube: Cube = Array.from({ length: n }, () =>
    Array.from({ length: n }, () => new Array(n).fill(0)),
  );

  for (let j = 0; j < n; j++) {
    for (let k = 0; k < n; k++) {
      if (front[j][k] === 1) {
        for (let i = 0; i < n; i++) cube[i][j][k] = 1;
      }
    }
  }
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < n; k++) {
      if (side[i][k] === 0) {
        for (let j = 0; j < n; j++) cube[i][j][k] = 0;
      }
    }
  }
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (top[i][j] === 0) {
        for (let k = 0; k < n; k++) cube[i][j][k] = 0;
      }
    }
  }

  let maxCount = 0;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      for (let k = 0; k < n; k++) {
        if (cube[i][j][k] === 1) maxCount++;
      }
    }
  }
  return { maxCount, maxLayout: cube };
}

// Monte-Carlo minimum: starting from maxLayout, repeatedly try to strip
// as many upper-floor (k>=1) cubes as possible while keeping every
// shadow intact, and keep the smallest surviving count seen across all
// trials. A cube at (i,j,k) is safe to remove when another cube
// already covers it in the same i-line (front/side-preserving via i),
// the same j-line (side/front-preserving via j), and the top
// projection at (i,j) is still guaranteed by a cube below (and, if
// (i,j,k) isn't the topmost occupied cell in that column, by having no
// cube directly above either -- removing top-down, same column, means
// "no cube above" becomes true as soon as the one above it was itself
// removed).
export function computeMinCount(maxLayout: Cube, n: number): number {
  const upperColumns: [number, number][] = [];
  let cntRand = 0;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      let hasUpper = false;
      for (let k = 1; k < n; k++) {
        if (maxLayout[i][j][k] === 1) {
          cntRand++;
          hasUpper = true;
        }
      }
      if (hasUpper) upperColumns.push([i, j]);
    }
  }

  const iterations = Math.max(1, n * n * cntRand * 5);
  let minSoFar = n * n * n;

  for (let iter = 0; iter < iterations; iter++) {
    const cube: Cube = maxLayout.map((plane) => plane.map((col) => col.slice()));
    const order = shuffle(upperColumns);

    for (const [i, j] of order) {
      for (let k = n - 1; k >= 1; k--) {
        if (cube[i][j][k] !== 1) continue;

        let judI = false;
        for (let ii = 0; ii < n; ii++) {
          if (ii !== i && cube[ii][j][k] === 1) {
            judI = true;
            break;
          }
        }
        if (!judI) continue;

        let judJ = false;
        for (let jj = 0; jj < n; jj++) {
          if (jj !== j && cube[i][jj][k] === 1) {
            judJ = true;
            break;
          }
        }
        if (!judJ) continue;

        const isTop = k === n - 1;
        const judK = isTop
          ? cube[i][j][k - 1] === 1
          : cube[i][j][k - 1] === 1 && cube[i][j][k + 1] === 0;

        if (judK) {
          cube[i][j][k] = 0;
        }
      }
    }

    let remaining = 0;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        for (let k = 0; k < n; k++) {
          if (cube[i][j][k] === 1) remaining++;
        }
      }
    }
    if (remaining < minSoFar) minSoFar = remaining;
  }

  return minSoFar;
}

// Generates a full round (projections + the single correct count for
// the requested mode), retrying from scratch when the result is too
// trivial to actually test spatial reasoning (correctAnswer is 0 --
// an empty cube -- or n³ -- a completely solid cube), same "retry
// until non-degenerate, capped attempts" shape as devils-plan's
// generateValidRound.
export function generateValidRound(n: number, mode: CubeMode): CubeGeneratedRound {
  for (let attempt = 0; attempt < MAX_GENERATE_ATTEMPTS; attempt++) {
    const cube = generateLayout(n);
    const { front, side, top } = computeProjections(cube, n);
    const { maxCount, maxLayout } = computeMaxCount(front, side, top, n);

    const correctAnswer = mode === "MAX" ? maxCount : computeMinCount(maxLayout, n);
    if (correctAnswer <= 0 || correctAnswer >= n * n * n) continue;

    return { frontView: front, sideView: side, topView: top, correctAnswer };
  }
  throw new Error("문제 생성에 실패했습니다. 다시 시도해주세요");
}

// Re-derives correctAnswer for the SAME front/side/top shadows under a
// different mode, without re-rolling the cube itself (R: 최대/최소
// 체크박스를 바꾸면 큐브는 그대로고 정답만 바뀌어야 함 -- 바꾸면 매번 새
// 큐브가 뽑히는 버그였음). maxLayout only needs to be recomputed when
// switching TO "MIN" (computeMinCount's own input); MAX just reads
// computeMaxCount's count directly, same as generateValidRound above.
export function recomputeAnswerForMode(
  frontView: Grid,
  sideView: Grid,
  topView: Grid,
  n: number,
  mode: CubeMode,
): number {
  const { maxCount, maxLayout } = computeMaxCount(frontView, sideView, topView, n);
  return mode === "MAX" ? maxCount : computeMinCount(maxLayout, n);
}
