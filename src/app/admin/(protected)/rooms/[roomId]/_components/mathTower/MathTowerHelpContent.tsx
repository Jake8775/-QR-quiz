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
  // Both combos' blockIndexOptions were re-verified to actually merge 2
  // distinct physical block sets each: "8+12+6" matches both [0,4,5]
  // (block 0 = {+,8} as leading) and [2,4,5] (block 2 = {/,8} as
  // leading, same number 8 so the dropped-operator result is
  // identical) -- same for "8+6*3" via [0,5,1]/[2,5,1]. This is exactly
  // the "다른 블록을 골랐는데 계산 결과가 같은 수식이 되면 하나로 묶인다"
  // rule the help text below calls out.
  answerCombinations: [
    {
      displayExpression: "8+12+6",
      blockIndexOptions: [
        [0, 4, 5],
        [2, 4, 5],
      ],
    },
    {
      displayExpression: "8+6*3",
      blockIndexOptions: [
        [0, 5, 1],
        [2, 5, 1],
      ],
    },
  ],
};

export function MathTowerHelpExample() {
  return <MathTowerBlockPreview round={EXAMPLE_ROUND} showAnswers />;
}

export const MATH_TOWER_HELP_TEXT = `블록 여러 개 중 이번 라운드의 목표층수만큼 골라 맨 위층부터 아래로 순서대로 쌓으면 수식이 완성됩니다.

가장 먼저 고른 블록이 맨 위층에 놓이며 연산 기호 없이 숫자만 쓰고, 그 다음에 고른 블록부터는 적힌 연산 기호가 그대로 들어갑니다. 계산은 ×÷를 +-보다 먼저 합니다. 모든 블록에는 원래 연산 기호가 있지만, 가장 먼저 고른 블록 하나만 그 기호가 빠집니다.

예시: 후보 블록 중 "8"(실제로는 +8)을 먼저 고르고 +12, +6을 이으면 8+12+6=26입니다. 그런데 세 번째 블록도 똑같이 "8"(실제로는 ÷8)이라서, 그 블록을 먼저 고르고 역시 +12, +6을 이어도 똑같이 8+12+6=26이 됩니다 — 이렇게 서로 다른 블록을 골랐는데 계산 결과가 같은 수식이 되면 하나의 정답으로만 인정됩니다. 같은 방식으로 8→×3→+6도 8+6×3=26이 되어 또 다른 정답입니다.

같은 블록 3개를 고르는 순서만 바꿔도(예: 8+12+6을 12+8+6이나 6+8+12 순서로) 계산 결과가 같다면 전부 같은 정답 하나로만 인정됩니다 — 이미 맞힌 조합을 순서만 바꿔 다시 제출해도 추가 점수 없이 "이미 맞힌 정답입니다"로 처리됩니다.

한 라운드에 정답 조합이 여러 개 있고 소진되지 않습니다 — 하나를 맞혀도 다른 조합을 더 찾아 제출하면 추가 점수를 받을 수 있고, 빠를수록 더 높은 점수를 받습니다.`;
