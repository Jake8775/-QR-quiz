"use client";

import { ProjectionGrid } from "@/components/cubeGame/ProjectionGrid";

// Participant-facing read-only display of the three projections,
// stacked in one column (vs. the presenter dashboard's side-by-side
// layout) since the participant's screen is a narrow phone viewport.
// Each projection is its own n×n square grid, same visual language as
// CubeProjectionPreview from the setup wizard.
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
      <ProjectionGrid label="앞에서 본 모습" grid={frontView} gridGapClassName="gap-1" borderWidthClassName="border" sizeRem={2.25} />
      <ProjectionGrid label="옆에서 본 모습" grid={sideView} gridGapClassName="gap-1" borderWidthClassName="border" sizeRem={2.25} />
      <ProjectionGrid label="위에서 본 모습" grid={topView} hasHeightAxis={false} gridGapClassName="gap-1" borderWidthClassName="border" sizeRem={2.25} />
    </div>
  );
}
