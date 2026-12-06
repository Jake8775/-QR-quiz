"use client";

import { displayOperator, formatDisplayExpression } from "@/lib/devilsPlan/format";
import type { GeneratedRound } from "@/lib/devilsPlan/generateRound";

// Presenter-only preview during room setup. showAnswers defaults to true
// (the presenter is a trusted party setting up the room, so there's no
// reason to hide anything by default), but can be turned off via the
// "진행자 화면에 정답 표시" checkbox in DevilsPlanRoomSetupForm's SETTINGS
// step (R: 새로고침해서 문제 만들 때 정답이 보이지 않게 하고 싶다) -- purely a
// client-side render decision, nothing persisted server-side for it.
//
// 2 columns on sm+ (3x3 grid on the left, "정답 N개" list on the right so
// both are visible at a glance), 1-column stack below that -- this
// component was originally room-setup-only (desktop), but is now also
// reused inside GameHelpOverlay, which a presenter can open on a phone
// (R: 게임 설명 화면이 모바일에서도 눌리지 않게).
export function DevilsPlanGridPreview({
  round,
  showAnswers = true,
}: {
  round: GeneratedRound;
  showAnswers?: boolean;
}) {
  return (
    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
      <div className="mx-auto w-full max-w-xs">
        <div className="grid grid-cols-3 gap-2">
          {round.terms.map((term, index) => (
            <div
              key={index}
              className="flex aspect-square w-full items-center justify-center rounded-lg border-2 border-zinc-300 bg-white text-2xl font-bold text-zinc-900"
            >
              {/* Every cell keeps its own operator here -- which cell
                  ends up "leading" (operator dropped) depends on which
                  one the PARTICIPANT clicks first, not on array index 0.
                  Hiding term[0]'s operator unconditionally was wrong:
                  it implied cell 0 permanently has no operator, which
                  isn't true (R: 좌측위가 10인데 +10이 맞는거아냐? 기호없이
                  숫자 생성 안되잖아). */}
              <span className="text-zinc-500">{displayOperator(term.operator)}</span>
              {term.number}
            </div>
          ))}
        </div>

        <p className="mt-4 text-center text-2xl font-bold text-zinc-900">
          목표: {round.targetNumber}
        </p>
      </div>

      <div>
        <p className="mb-2 text-lg font-medium text-zinc-600">
          정답 {round.answerCombinations.length}개
        </p>
        {showAnswers ? (
          <div className="flex flex-col gap-1.5">
            {round.answerCombinations.map((combo, i) => (
              <div
                key={i}
                className="rounded-md bg-zinc-50 px-3 py-2 text-lg text-zinc-700"
              >
                {formatDisplayExpression(combo.displayExpression)} = {round.targetNumber}
              </div>
            ))}
          </div>
        ) : (
          <p className="rounded-md bg-zinc-50 px-3 py-2 text-base text-zinc-400">
            정답이 숨겨져 있습니다
          </p>
        )}
      </div>
    </div>
  );
}
