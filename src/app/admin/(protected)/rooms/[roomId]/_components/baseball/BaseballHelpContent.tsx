"use client";

import { BaseballHistoryTable, type BaseballGuessRow } from "@/components/baseball/BaseballHistoryTable";

// Baseball has no room-setup preview component to reuse (presenter
// types digits directly or picks "랜덤" -- no generated grid/shape to
// render) -- BaseballHistoryTable (already used live on
// BaseballProgressDashboard) is the closest existing visualization, so
// it's reused here instead. Verified by running computeStrikeBall()
// directly: secret "492" against "429"→1S2B0O, "815"→0S0B3O (ALL OUT),
// "492"→3S0B0O (exact match).
const EXAMPLE_ROWS: BaseballGuessRow[] = [
  { roundIndex: 0, nickname: "민수", guess: "429", strikes: 1, balls: 2, outs: 0, isTimeout: false },
  { roundIndex: 0, nickname: "지은", guess: "815", strikes: 0, balls: 0, outs: 3, isTimeout: false },
  { roundIndex: 0, nickname: "민수", guess: "492", strikes: 3, balls: 0, outs: 0, isTimeout: false },
];

export function BaseballHelpExample() {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-lg text-zinc-600">
        데모용 정답: <span className="font-bold text-zinc-900">4-9-2</span> (실제 게임에서는
        &quot;랜덤&quot; 모드일 경우 진행자도 정답을 볼 수 없습니다)
      </p>
      <BaseballHistoryTable rows={EXAMPLE_ROWS} allowMultiColumn />
    </div>
  );
}

export const BASEBALL_HELP_TEXT = `서로 다른 숫자로 이루어진 정답이 매 라운드 하나씩 정해집니다(자리수는 진행자가 설정).

좌석 순서대로 차례가 돌아오면 제한 시간 안에 추측해서 제출합니다. 숫자와 자리가 둘 다 맞으면 스트라이크(S), 숫자만 맞으면 볼(B), 둘 다 안 맞으면 아웃(O)입니다. S와 B가 모두 0이면 "ALL OUT"으로 표시됩니다.

모든 시도는 전원에게 공개되니, 내 차례가 아닐 때도 다른 사람의 시도를 참고할 수 있습니다. 자리수만큼 스트라이크를 맞히면 그 즉시 라운드가 종료됩니다.`;
