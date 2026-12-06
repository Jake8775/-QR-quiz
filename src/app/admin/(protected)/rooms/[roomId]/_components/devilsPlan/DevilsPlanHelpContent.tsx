"use client";

import { DevilsPlanGridPreview } from "../../../new-devils-plan/_components/DevilsPlanGridPreview";
import type { GeneratedRound } from "@/lib/devilsPlan/generateRound";

// Static example verified by actually running generateRound.ts's
// algorithm (not hand-picked) -- 10-9/9=9 and 9-10+10=9 both evaluate
// to target 9 under the real evaluateExpression/extractAnswerCombinations
// logic. GeneratedRound is imported type-only (generateRound.ts is
// "server-only") -- this literal is never produced by calling that
// function at runtime.
const EXAMPLE_ROUND: GeneratedRound = {
  terms: [
    { operator: "-", number: 10 },
    { operator: "/", number: 9 },
    { operator: "+", number: 15 },
    { operator: "+", number: 7 },
    { operator: "+", number: 10 },
    { operator: "/", number: 9 },
    { operator: "-", number: 10 },
    { operator: "-", number: 9 },
    { operator: "/", number: 13 },
  ],
  targetNumber: 9,
  answerCombinations: [
    { displayExpression: "10-9/9", cellIndexOptions: [[0, 7, 1]] },
    { displayExpression: "9-10+10", cellIndexOptions: [[1, 0, 4]] },
  ],
};

export function DevilsPlanHelpExample() {
  return <DevilsPlanGridPreview round={EXAMPLE_ROUND} showAnswers />;
}

export const DEVILS_PLAN_HELP_TEXT = `9개 칸 중 3개를 순서대로 골라 수식을 만들어 목표 숫자를 맞힙니다.

처음 고른 칸은 연산 기호 없이 숫자만 쓰고, 두 번째·세 번째 칸은 적힌 연산 기호와 숫자를 그대로 이어 붙입니다. 계산은 ×÷를 +-보다 먼저 합니다. 예시: 10, -9/9, +15, +7, +10, /9, -10, -9, /13 중 "10"→"-9"→"/9"를 고르면 10-9÷9=9가 되어 목표 9와 일치합니다.

정답은 선착순 소진형입니다 — 누가 먼저 맞히면 그 조합은 사라지니, 남은 정답 개수를 보며 다른 조합을 찾으세요.`;
