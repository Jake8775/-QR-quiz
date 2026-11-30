"use client";

// Participant-facing read-only display of the three projections,
// stacked in one column (vs. the presenter dashboard's side-by-side
// layout) since the participant's screen is a narrow phone viewport.
// Each projection is its own n×n square grid, same visual language as
// CubeProjectionPreview from the setup wizard.
function ProjectionGrid({ label, grid }: { label: string; grid: number[][] }) {
  const n = grid.length;
  return (
    <div className="flex flex-col items-center gap-1">
      <p className="text-xs font-medium text-zinc-500">{label}</p>
      <div
        className="grid gap-1"
        style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`, width: `${n * 2.25}rem` }}
      >
        {grid.map((row, i) =>
          row.map((cell, j) => (
            <div
              key={`${i}-${j}`}
              className={`aspect-square rounded-sm border ${
                cell === 1
                  ? "border-zinc-700 bg-zinc-700"
                  : "border-zinc-200 bg-zinc-50"
              }`}
            />
          )),
        )}
      </div>
    </div>
  );
}

export function CubeProjectionView({
  frontView,
  sideView,
  topView,
}: {
  frontView: number[][];
  sideView: number[][];
  topView: number[][];
}) {
  return (
    <div className="flex flex-col items-center gap-4">
      <ProjectionGrid label="앞에서 본 모습" grid={frontView} />
      <ProjectionGrid label="옆에서 본 모습" grid={sideView} />
      <ProjectionGrid label="위에서 본 모습" grid={topView} />
    </div>
  );
}
