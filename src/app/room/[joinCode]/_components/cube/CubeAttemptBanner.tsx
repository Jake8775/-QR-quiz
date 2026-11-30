"use client";

import { useEffect, useState } from "react";

type RoundStatus = "OPEN" | "CLAIMED" | "ROUND_FINISHED" | "GAME_FINISHED";

function computeRemaining(expiresAt: string): number {
  return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 1000));
}

// First-come-first-served, same "claim" button semantics as
// DevilsPlanAttemptBanner, but the attempt itself is a number
// input/keypad rather than a 3-cell grid pick -- a cube round only
// ever asks for a single integer guess.
export function CubeAttemptBanner({
  isMyTurn,
  holderNickname,
  roundStatus,
  claimExpiresAt,
  onClaim,
  onSubmit,
  submitting,
  error,
}: {
  isMyTurn: boolean;
  holderNickname: string | null;
  roundStatus: RoundStatus;
  claimExpiresAt: string | null;
  onClaim: () => void;
  onSubmit: (value: number) => void;
  submitting: boolean;
  error: string | null;
}) {
  const [inputValue, setInputValue] = useState("");
  const [remaining, setRemaining] = useState<number | null>(() =>
    claimExpiresAt ? computeRemaining(claimExpiresAt) : null,
  );

  useEffect(() => {
    if (!claimExpiresAt) return;
    const interval = setInterval(() => setRemaining(computeRemaining(claimExpiresAt)), 500);
    return () => clearInterval(interval);
  }, [claimExpiresAt]);

  const parsedValue = inputValue.trim() === "" ? null : Number(inputValue);
  const canSubmit =
    isMyTurn &&
    roundStatus === "CLAIMED" &&
    parsedValue !== null &&
    Number.isInteger(parsedValue) &&
    parsedValue >= 0;

  if (isMyTurn && roundStatus === "CLAIMED") {
    return (
      <div className="flex w-full flex-col items-center gap-3">
        <p className="text-sm text-zinc-500">
          남은 시간 <span className="font-semibold text-zinc-900">{remaining}초</span>
        </p>
        <input
          type="number"
          inputMode="numeric"
          min={0}
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          disabled={submitting}
          placeholder="개수를 입력하세요"
          className="w-full rounded-md border border-zinc-300 px-4 py-3 text-center text-2xl font-bold text-zinc-900 outline-none focus:border-zinc-500 disabled:opacity-60"
        />
        <button
          type="button"
          onClick={() => {
            if (parsedValue === null) return;
            onSubmit(parsedValue);
            setInputValue("");
          }}
          disabled={!canSubmit || submitting}
          className="rounded-md bg-zinc-900 px-6 py-2 text-sm font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-50"
        >
          제출하기
        </button>
        {error && <p className="text-center text-sm text-red-600">{error}</p>}
      </div>
    );
  }

  if (roundStatus === "CLAIMED") {
    return (
      <div className="flex flex-col items-center gap-1">
        <p className="text-sm text-zinc-700">{holderNickname ?? "다른 참가자"}님 시도 중</p>
        {remaining !== null && <p className="text-xs text-zinc-400">남은 시간 {remaining}초</p>}
        {error && <p className="text-center text-sm text-red-600">{error}</p>}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <button
        type="button"
        onClick={onClaim}
        disabled={submitting || roundStatus !== "OPEN"}
        className="rounded-md bg-zinc-900 px-8 py-3 text-lg font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-50"
      >
        정답시도?
      </button>
      {error && <p className="text-center text-sm text-red-600">{error}</p>}
    </div>
  );
}
