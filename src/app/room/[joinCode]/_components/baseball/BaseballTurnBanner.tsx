"use client";

import { useState } from "react";
import { BaseballKeypad } from "./BaseballKeypad";

// The big countdown itself now lives at the top of
// BaseballParticipantClient (CountdownTimer, visible to everyone, not
// just whoever's turn it is) -- this banner only handles the
// turn-specific UI (keypad vs. "OO님 차례" text).
export function BaseballTurnBanner({
  isMyTurn,
  currentTurnNickname,
  roundStatus,
  roundWinnerNickname,
  revealedAnswer,
  isLastRound,
  digitCount,
  turnExpiresAt,
  onSubmitGuess,
  submitting,
  error,
}: {
  isMyTurn: boolean;
  currentTurnNickname: string | null;
  roundStatus: "TURN_ACTIVE" | "ROUND_FINISHED" | "GAME_FINISHED";
  roundWinnerNickname: string | null;
  revealedAnswer: string | null;
  isLastRound: boolean;
  digitCount: number;
  turnExpiresAt: string | null;
  onSubmitGuess: (guess: string) => void;
  submitting: boolean;
  error: string | null;
}) {
  // Caller re-mounts this component (keyed by round/nickname/status AND
  // turnExpiresAt) each time a new turn starts, so `guess` only ever
  // needs to initialize once per turn -- same pattern as QuestionView's
  // localSubmitted/remaining.
  const [guess, setGuess] = useState("");

  // Belt-and-suspenders reset, done during render (not an effect) --
  // same defense-in-depth as CubeAttemptBanner/DevilsPlanAttemptBanner's
  // identical guard, in case the parent's key is ever bypassed (e.g. a
  // batched update that skips an intermediate render). turnExpiresAt is
  // a fresh timestamp on every single turn hand-off, including the same
  // participant getting the turn right back (reported bug: 전에 입력한
  // 숫자가 그대로 남아있음).
  const [lastTurnExpiresAt, setLastTurnExpiresAt] = useState(turnExpiresAt);
  if (turnExpiresAt !== lastTurnExpiresAt) {
    setLastTurnExpiresAt(turnExpiresAt);
    setGuess("");
  }

  if (isMyTurn && roundStatus === "TURN_ACTIVE") {
    return (
      <div className="flex flex-col gap-3">
        <BaseballKeypad
          digitCount={digitCount}
          value={guess}
          onChange={setGuess}
          onSubmit={() => onSubmitGuess(guess)}
          disabled={submitting}
        />
        {error && <p className="text-center text-sm text-red-600">{error}</p>}
      </div>
    );
  }

  if (roundStatus === "ROUND_FINISHED") {
    return (
      <div className="flex flex-col items-center gap-1">
        <p className="text-lg font-semibold text-zinc-900">
          {isLastRound ? "마지막 라운드 종료" : "라운드 종료"}
        </p>
        {roundWinnerNickname && (
          <p className="text-base text-zinc-700">🏆 {roundWinnerNickname}님 승리</p>
        )}
        {revealedAnswer && (
          <p className="text-lg font-bold text-blue-700">정답: {revealedAnswer}</p>
        )}
        <p className="text-sm text-zinc-500">
          진행자가 {isLastRound ? "순위를 보여주면" : "다음 라운드로 넘기면"} 이어서 진행됩니다.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <p className="text-lg text-zinc-700">{currentTurnNickname ?? "대기 중"} 님 차례</p>
    </div>
  );
}
