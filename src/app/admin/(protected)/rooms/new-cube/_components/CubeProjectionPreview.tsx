"use client";

import { ProjectionGrid } from "@/components/cubeGame/ProjectionGrid";

// Presenter-only preview during room setup -- renders the three
// projections (front/side/top) as n×n square grids. Unlike
// DevilsPlanGridPreview, correctAnswer is deliberately never passed
// in or rendered here (R4: 정답 개수를 항상 숨김, including during
// room-creation preview).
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
        <ProjectionGrid
          label="앞에서 본 모습"
          grid={frontView}
          gridGapClassName="gap-1"
          borderWidthClassName="border"
          sizeRem={2.5}
        />
        <ProjectionGrid
          label="옆에서 본 모습"
          grid={sideView}
          gridGapClassName="gap-1"
          borderWidthClassName="border"
          sizeRem={2.5}
        />
        <ProjectionGrid
          label="위에서 본 모습"
          grid={topView}
          hasHeightAxis={false}
          gridGapClassName="gap-1"
          borderWidthClassName="border"
          sizeRem={2.5}
        />
      </div>
      <p className="text-center text-xs font-medium text-amber-600">
        정답은 공개되지 않습니다
      </p>
    </div>
  );
}
