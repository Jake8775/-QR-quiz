"use client";

import { useEffect, useState } from "react";

function computeRemaining(expiresAt: string): number {
  return Math.max(0, (new Date(expiresAt).getTime() - Date.now()) / 1000);
}

// ratio 1 (time just claimed) -> blue, ratio 0 (time's up) -> red. Same
// formula as BaseballProgressDashboard's gaugeColor -- reused here so
// the participant's own countdown reads consistently with what the
// presenter's screen already shows for the same deadline.
function gaugeColor(ratio: number): string {
  const hue = Math.max(0, Math.min(210, ratio * 210));
  return `hsl(${hue}, 85%, 50%)`;
}

// Large, always-visible digital countdown shown at the top of every
// MATH_GAME sub-game's participant screen -- previously only the
// person holding the turn/lock saw a small "남은 시간 Ns" text; everyone
// else (and the active holder) now sees the same big number so nobody
// has to squint or guess how much time is left (R: 참가자도 타이머
// 시간을 알았으면 좋겠다, 상단에 크게).
export function CountdownTimer({
  expiresAt,
  timeLimitSeconds,
}: {
  expiresAt: string | null;
  timeLimitSeconds: number;
}) {
  // `tick` only exists to force a re-render every 200ms -- the actual
  // remaining time is recomputed from `expiresAt` on every render
  // (never stored in state), so it's always current the instant
  // `expiresAt` itself changes (a new turn/claim) without waiting on an
  // effect to catch up.
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!expiresAt) return;
    const interval = setInterval(() => setTick((t) => t + 1), 200);
    return () => clearInterval(interval);
  }, [expiresAt]);

  if (!expiresAt) return null;

  const remaining = computeRemaining(expiresAt);
  const ratio = Math.max(0, Math.min(1, remaining / timeLimitSeconds));

  return (
    <p className="text-center text-5xl font-bold tabular-nums" style={{ color: gaugeColor(ratio) }}>
      {Math.ceil(remaining)}
      <span className="ml-1 text-xl">초</span>
    </p>
  );
}
