"use client";

import { useState } from "react";

type RoundStatus = "OPEN" | "CLAIMED" | "ROUND_FINISHED" | "GAME_FINISHED";

// First-come-first-served, same "claim" button semantics as
// DevilsPlanAttemptBanner, but the attempt itself is a number
// input/keypad rather than a 3-cell grid pick -- a cube round only
// ever asks for a single integer guess. The big countdown itself lives
// at the top of CubeParticipantClient (CountdownTimer, visible to
// everyone), not in this banner.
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

  // Belt-and-suspenders reset, done during render (not an effect) so it
  // takes effect before this render ever paints a stale value -- same
  // defense-in-depth as DevilsPlanAttemptBanner's identical guard (the
  // parent's key already includes claimExpiresAt too, so this only
  // matters if that remount is ever bypassed). claimExpiresAt is a
  // fresh timestamp on every single claim, including the same
  // participant re-claiming.
  const [lastClaimExpiresAt, setLastClaimExpiresAt] = useState(claimExpiresAt);
  if (claimExpiresAt !== lastClaimExpiresAt) {
    setLastClaimExpiresAt(claimExpiresAt);
    setInputValue("");
  }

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
