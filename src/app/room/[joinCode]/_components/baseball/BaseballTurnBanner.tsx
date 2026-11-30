"use client";

import { useEffect, useState } from "react";
import { BaseballKeypad } from "./BaseballKeypad";

function computeRemaining(expiresAt: string): number {
  return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 1000));
}

export function BaseballTurnBanner({
  isMyTurn,
  currentTurnNickname,
  roundStatus,
  turnExpiresAt,
  digitCount,
  onClaimTurn,
  onSubmitGuess,
  submitting,
  error,
}: {
  isMyTurn: boolean;
  currentTurnNickname: string | null;
  roundStatus: "WAITING_TURN" | "TURN_ACTIVE" | "ROUND_FINISHED" | "GAME_FINISHED";
  turnExpiresAt: string | null;
  digitCount: number;
  onClaimTurn: () => void;
  onSubmitGuess: (guess: string) => void;
  submitting: boolean;
  error: string | null;
}) {
  // Caller re-mounts this component (keyed by turnExpiresAt) each time a
  // new turn starts, so `guess` only ever needs to initialize once per
  // turn -- same pattern as QuestionView's localSubmitted/remaining.
  const [guess, setGuess] = useState("");
  const [remaining, setRemaining] = useState<number | null>(() =>
    turnExpiresAt ? computeRemaining(turnExpiresAt) : null,
  );

  useEffect(() => {
    if (!turnExpiresAt) return;
    const interval = setInterval(() => setRemaining(computeRemaining(turnExpiresAt)), 500);
    return () => clearInterval(interval);
  }, [turnExpiresAt]);

  if (isMyTurn && roundStatus === "TURN_ACTIVE") {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-center text-sm text-zinc-500">
          남은 시간 <span className="font-semibold text-zinc-900">{remaining}초</span>
        </p>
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

  if (isMyTurn && roundStatus === "WAITING_TURN") {
    return (
      <div className="flex flex-col items-center gap-3">
        <p className="text-lg font-medium text-zinc-900">내 차례입니다</p>
        <button
          type="button"
          onClick={onClaimTurn}
          disabled={submitting}
          className="rounded-md bg-zinc-900 px-8 py-4 text-lg font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-50"
        >
          정답시도?
        </button>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <p className="text-lg text-zinc-700">{currentTurnNickname ?? "대기 중"} 님 차례</p>
      {roundStatus === "TURN_ACTIVE" && remaining !== null && (
        <p className="text-sm text-zinc-400">남은 시간 {remaining}초</p>
      )}
      <button
        type="button"
        disabled
        className="rounded-md bg-zinc-200 px-8 py-4 text-lg font-medium text-zinc-400"
      >
        정답시도?
      </button>
    </div>
  );
}
