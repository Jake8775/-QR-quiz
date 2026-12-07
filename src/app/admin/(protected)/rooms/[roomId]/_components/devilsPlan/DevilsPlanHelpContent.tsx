"use client";

import { DevilsPlanGridPreview } from "../../../new-devils-plan/_components/DevilsPlanGridPreview";
import type { GeneratedRound } from "@/lib/devilsPlan/generateRound";

// Static example verified by actually running generateRound.ts's
// algorithm (not hand-picked). terms[0]=+13 and terms[2]=/13 both carry
// the number 13 -- since whichever cell is clicked FIRST drops its own
// operator, picking either one as the leading cell (with cells 3,4 as
// the other two) produces the identical expression "13+11-8"=16. Two
// physically different 3-cell sets, merged into ONE answer by
// extractAnswerCombinations' canonicalSignature step (this is exactly
// the "다른 3칸을 골랐는데 계산 결과가 같은 수식이 되면 하나로 묶인다" rule
// the help text below calls out). GeneratedRound is imported type-only
// (generateRound.ts is "server-only").
const EXAMPLE_ROUND: GeneratedRound = {
  terms: [
    { operator: "+", number: 13 },
    { operator: "/", number: 10 },
    { operator: "/", number: 13 },
    { operator: "+", number: 11 },
    { operator: "-", number: 8 },
    { operator: "/", number: 5 },
    { operator: "/", number: 3 },
    { operator: "/", number: 7 },
    { operator: "/", number: 6 },
  ],
  targetNumber: 16,
  answerCombinations: [
    {
      displayExpression: "13+11-8",
      cellIndexOptions: [
        [0, 3, 4],
        [2, 3, 4],
      ],
    },
  ],
};

export function DevilsPlanHelpExample() {
  return <DevilsPlanGridPreview round={EXAMPLE_ROUND} showAnswers />;
}

export const DEVILS_PLAN_HELP_TEXT = `9개 칸 중 3개를 순서대로 골라 수식을 만들어 목표 숫자를 맞힙니다.

가장 먼저 고른 칸은 연산 기호 없이 숫자만 쓰고, 두 번째·세 번째 칸은 적힌 연산 기호와 숫자를 그대로 이어 붙입니다. 계산은 ×÷를 +-보다 먼저 합니다. 모든 칸에는 원래 연산 기호가 있지만, 가장 먼저 고른 칸 하나만 그 기호가 빠집니다 — 특정 칸이 원래부터 기호가 없는 게 아닙니다.

예시: 좌측 위 "13"(실제로는 +13), 네 번째 "11", 다섯 번째 "-8" 칸을 이 순서로 고르면 13+11-8=16입니다. 그런데 세 번째 칸도 똑같이 "13"(실제로는 /13)이라서, 그 칸을 가장 먼저 고르고 역시 11→-8 순서로 이어도 똑같이 13+11-8=16이 됩니다. 이렇게 서로 다른 3칸을 골랐는데 계산 결과가 같은 수식이 되면 하나의 정답으로만 인정됩니다 — 이미 누가 맞힌 수식을 다른 칸 조합으로 다시 내도 중복으로 처리됩니다.

같은 3칸을 고르는 순서만 바꿔도(예: 13+11-8을 11+13-8이나 -8+13+11 순서로) 계산 결과가 같다면 전부 같은 정답 하나로만 인정됩니다 — 이미 누가 맞힌 조합을 순서만 바꿔 다시 내도 새로운 정답으로 인정되지 않고 중복으로 처리됩니다.

정답은 선착순 소진형입니다 — 누가 먼저 맞히면 그 조합은 사라지니, 남은 정답 개수를 보며 다른 조합을 찾으세요.`;
