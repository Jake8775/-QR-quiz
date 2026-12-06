"use client";

import { CubeProjectionPreview } from "../../../new-cube/_components/CubeProjectionPreview";

// Static example verified by actually running generateRound.ts's
// algorithm (not hand-drawn -- a hand-drawn earlier draft produced a
// shadow combination no real cube could ever project, see
// docs/brain-game-rules.md 섹션 7). frontView/sideView/topView use the
// same raw axes generateValidRound() produces (frontView[j][k] etc) --
// ProjectionGrid does its own axis handling, so these must NOT be
// pre-rotated for display.
const EXAMPLE_FRONT = [
  [1, 1, 1],
  [1, 1, 0],
  [0, 0, 0],
];
const EXAMPLE_SIDE = [
  [1, 1, 1],
  [1, 1, 0],
  [1, 0, 0],
];
const EXAMPLE_TOP = [
  [1, 1, 0],
  [1, 1, 0],
  [1, 0, 0],
];
const EXAMPLE_MAX_COUNT = 10;
const EXAMPLE_MIN_COUNT = 8;

export function CubeHelpExample({ mode }: { mode: "MAX" | "MIN" }) {
  return (
    <CubeProjectionPreview
      frontView={EXAMPLE_FRONT}
      sideView={EXAMPLE_SIDE}
      topView={EXAMPLE_TOP}
      correctAnswer={mode === "MAX" ? EXAMPLE_MAX_COUNT : EXAMPLE_MIN_COUNT}
      showAnswers
    />
  );
}

export const CUBE_HELP_TEXT = `쌓인 블록을 앞/옆/위 세 방향에서 본 그림자(실루엣)만 보고, 블록이 몇 개 있었는지 맞히는 게임입니다. 블록은 바닥부터 빈틈없이 쌓여 있습니다.

같은 그림자라도 뒤에 숨은 블록 수가 다를 수 있어서, 그림자를 유지하며 쌓을 수 있는 "최대" 개수와 "최소" 개수가 서로 다릅니다. 지금 보이는 예시는 최대 10개, 최소 8개입니다 — 화면에 표시된 모드(최대/최소)를 꼭 확인하세요.

"정답시도?"를 가장 먼저 누른 사람만 입력할 수 있습니다(선착순). 오답이면 감점되고 라운드는 계속되어 다시 누구나 시도할 수 있습니다.`;
