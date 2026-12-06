"use client";

import { MathTowerBlockPreview } from "../../../new-math-tower/_components/MathTowerBlockPreview";
import type { GeneratedRound } from "@/lib/mathTowerGame/generateRound";

// Static example verified by actually running generateRound.ts's
// algorithm (not hand-picked) -- an earlier draft claimed two of these
// 8 blocks were "guaranteed unused decoys", which a full-permutation
// re-check showed was false (every block can appear in SOME valid
// combo for a given target) -- so this example deliberately avoids any
// "unused block" framing. GeneratedRound is imported type-only
// (generateRound.ts is "server-only").
const EXAMPLE_ROUND: GeneratedRound = {
  layerCount: 3,
  blocks: [
    { operator: "+", number: 8 },
    { operator: "*", number: 3 },
    { operator: "/", number: 8 },
    { operator: "/", number: 11 },
    { operator: "+", number: 12 },
    { operator: "+", number: 6 },
    { operator: "-", number: 14 },
    { operator: "*", number: 4 },
  ],
  targetNumber: 26,
  answerCombinations: [
    { displayExpression: "8+12+6", blockIndexOptions: [[0, 4, 5]] },
    { displayExpression: "8+6*3", blockIndexOptions: [[0, 5, 1]] },
  ],
};

export function MathTowerHelpExample() {
  return <MathTowerBlockPreview round={EXAMPLE_ROUND} showAnswers />;
}

export const MATH_TOWER_HELP_TEXT = `블록 여러 개 중 이번 라운드의 목표층수만큼 골라 맨 아래부터 쌓으면 수식이 완성됩니다.

맨 처음(1층) 블록은 연산 기호 없이 숫자만 쓰고, 그 위부터는 적힌 연산 기호가 그대로 들어갑니다. 계산은 ×÷를 +-보다 먼저 합니다. 예시: 후보 블록 중 8→+12→+6을 쌓으면 8+12+6=26, 8→+6→×3을 쌓으면 8+6×3=26으로 둘 다 목표 26과 일치합니다.

한 라운드에 정답 조합이 여러 개 있고 소진되지 않습니다 — 하나를 맞혀도 다른 조합을 더 찾아 제출하면 추가 점수를 받을 수 있고, 빠를수록 더 높은 점수를 받습니다.`;
