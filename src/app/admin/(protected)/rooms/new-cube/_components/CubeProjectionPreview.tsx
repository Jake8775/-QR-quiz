"use client";

// Presenter-only preview during room setup -- renders the three
// projections (front/side/top) as n×n square grids. Unlike
// DevilsPlanGridPreview, correctAnswer is deliberately never passed
// in or rendered here (R4: 정답 개수를 항상 숨김, including during
// room-creation preview).
function ProjectionGrid({ label, grid }: { label: string; grid: number[][] }) {
  const n = grid.length;
  return (
    <div className="flex flex-col items-center gap-2">
      <p className="text-sm font-medium text-zinc-500">{label}</p>
      <div
        className="grid gap-1"
        style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`, width: `${n * 2.5}rem` }}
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

export function CubeProjectionPreview({
  frontView,
  sideView,
  topView,
}: {
  frontView: number[][];
  sideView: number[][];
  topView: number[][];
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap justify-center gap-6">
        <ProjectionGrid label="앞에서 본 모습" grid={frontView} />
        <ProjectionGrid label="옆에서 본 모습" grid={sideView} />
        <ProjectionGrid label="위에서 본 모습" grid={topView} />
      </div>
      <p className="text-center text-xs font-medium text-amber-600">
        정답은 공개되지 않습니다
      </p>
    </div>
  );
}
