"use client";

import { ProjectionGrid } from "@/components/cubeGame/ProjectionGrid";

// Presenter-only preview during room setup -- renders the three
// projections (front/side/top) as n×n square grids. correctAnswer is
// shown only when showAnswers is true (default), controlled by the
// "진행자 화면에 정답 표시" checkbox in CubeRoomSetupForm's SETTINGS step --
// same pattern as DevilsPlanGridPreview/MathTowerBlockPreview (R:
// 수식완성/수식의탑과 동일한 기능으로). This intentionally supersedes the
// original R4 "always hidden, even during setup preview" design -- the
// live in-game dashboard (CubeProgressDashboard) is unaffected and still
// unconditionally hides the answer until ROUND_FINISHED regardless of
// this toggle; only the setup-time preview is controlled here.
export function CubeProjectionPreview({
  frontView,
  sideView,
  topView,
  correctAnswer,
  showAnswers = true,
}: {
  frontView: number[][];
  sideView: number[][];
  topView: number[][];
  correctAnswer: number;
  showAnswers?: boolean;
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
      {showAnswers ? (
        <p className="text-center text-2xl font-bold text-zinc-900">정답: {correctAnswer}개</p>
      ) : (
        <p className="text-center text-xs font-medium text-amber-600">정답이 숨겨져 있습니다</p>
      )}
    </div>
  );
}
