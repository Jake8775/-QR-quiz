"use client";

// Shared square-grid renderer for a cube round's front/side/top
// projection, used by the setup preview, presenter dashboard, and
// participant screen alike (previously each had its own copy, which is
// how the axis bug below went unnoticed in two of the three).
//
// Axis bug this fixes: front[j][k] and side[i][k] are indexed
// [horizontal-position][height] (see generateRound.ts's
// computeProjections -- front[j][k]=1 means "occupied at horizontal
// slot j, floor k"). The previous renderers did
// `grid.map((row, i) => row.map((cell, j) => ...))`, which draws the
// grid's OUTER index as the screen row (vertical) and INNER index as
// the screen column (horizontal) -- i.e. it drew height (k) running
// horizontally and the horizontal position (j or i) running
// vertically. The picture was effectively rotated 90°, so "which row
// is the ground floor" was visually meaningless -- cubes could look
// like they were floating with nothing under them even though the
// underlying data always respects gravity (verified: front/side's
// per-column monotonicity in k structurally prevents computeMaxCount/
// computeMinCount from producing a floating cube).
//
// Fix: for front/side, iterate the display rows top-to-bottom as
// k = n-1 .. 0 (so increasing height goes up the screen, floor k=0
// lands on the bottom row) and columns left-to-right as the
// grid's first index (the actual horizontal position).
//
// topView has no height axis ([i][j], both floor-plane coordinates),
// but it still has its own axis bug: it was drawn as display-row=j,
// display-col=i, which doesn't match what "본 큐브"(looking straight
// down the Z axis per the user's XYZ definition) actually looks like
// -- verified against a user-provided 2x2x2 example (cubes at
// i=0,j=0 and i=1,j=0 only) where the correct top-down picture is two
// cells stacked in the SAME column (vertical), not side-by-side in
// the same row. That requires display-row=i, display-col=j.
export function ProjectionGrid({
  label,
  grid,
  hasHeightAxis = true,
  gridGapClassName = "gap-1.5",
  borderWidthClassName = "border-2",
  sizeRem = 3,
}: {
  label: string;
  grid: number[][];
  /** false for the top-down view, which has no height axis to flip/transpose. */
  hasHeightAxis?: boolean;
  gridGapClassName?: string;
  borderWidthClassName?: string;
  sizeRem?: number;
}) {
  const n = grid.length;
  // grid is [horizontalPos][height] for front/side, [i][j] for top.
  // Build display rows top-to-bottom; for the height-axis views that
  // means row 0 of the *display* is height n-1, row n-1 is height 0.
  const displayRows = Array.from({ length: n }, (_, displayRow) => {
    if (hasHeightAxis) {
      const height = n - 1 - displayRow;
      return Array.from({ length: n }, (_, col) => grid[col][height]);
    }
    // top view: grid is [i][j] -- display row is i, display col is j.
    return Array.from({ length: n }, (_, col) => grid[displayRow][col]);
  });

  return (
    <div className="flex flex-col items-center gap-2">
      <p className="text-sm font-medium text-zinc-500">{label}</p>
      <div
        className={`grid ${gridGapClassName}`}
        style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`, width: `${n * sizeRem}rem` }}
      >
        {displayRows.map((row, r) =>
          row.map((cell, c) => (
            <div
              key={`${r}-${c}`}
              className={`aspect-square rounded-sm ${borderWidthClassName} ${
                cell === 1 ? "border-blue-500 bg-blue-500" : "border-zinc-200 bg-zinc-50"
              }`}
            />
          )),
        )}
      </div>
    </div>
  );
}
