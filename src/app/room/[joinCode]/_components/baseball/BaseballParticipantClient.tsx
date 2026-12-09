"use client";

import { useEffect, useRef, useState } from "react";
import { SafetyBackdrop } from "@/components/SafetyBackdrop";
import { CountdownTimer } from "@/components/CountdownTimer";
import { BaseballHistoryTable, type BaseballGuessRow } from "@/components/baseball/BaseballHistoryTable";
import { getAttemptBackgroundState, ATTEMPT_BACKGROUND_CLASS } from "@/lib/participantBackground";
import { BaseballTurnBanner } from "./BaseballTurnBanner";
import { BaseballWinnerBanner } from "./BaseballWinnerBanner";
import { KickedNotice } from "../KickedNotice";
import { startJitteredPolling } from "@/lib/jitteredPolling";

const HEARTBEAT_INTERVAL_MS = 15_000;
const HEARTBEAT_JITTER_MS = 1_500;
const POLL_INTERVAL_MS = 2_500;
const POLL_JITTER_MS = 400;

type RunStatus = "LOBBY" | "QUESTION_OPEN" | "FINISHED" | "KICKED";
type RoundStatus = "TURN_ACTIVE" | "ROUND_FINISHED" | "GAME_FINISHED";

type BaseballStateResponse = {
  status: RunStatus;
  isMyTurn: boolean;
  currentTurnNickname: string | null;
  roundStatus: RoundStatus;
  turnExpiresAt: string | null;
  timeLimitSeconds: number;
  digitCount: number;
  currentRoundIndex: number;
  roundCount: number;
  guessHistory: BaseballGuessRow[];
  roundResults: { roundIndex: number; winnerNickname: string | null }[];
  revealedAnswer: string | null;
  finalStandings?: { nickname: string; roundWins: number; rank: number }[];
  // KICKED only.
  reason?: string | null;
};

export function BaseballParticipantClient({
  joinCode,
  quizTitle,
  nickname,
}: {
  joinCode: string;
  quizTitle: string;
  nickname: string;
}) {
  const [data, setData] = useState<BaseballStateResponse | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const pollRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    let cancelled = false;

    async function poll() {
      try {
        const res = await fetch(`/room/${joinCode}/baseball/state`);
        if (!res.ok) return;
        const json = (await res.json()) as BaseballStateResponse;
        if (!cancelled) {
          // Batched in the same tick as this poll's own state update
          // (not a separate `finally` in the action handler) -- see
          // runActionThenPoll's comment for why that matters. A no-op
          // when nothing was submitting (every routine interval tick).
          setData(json);
          setSubmitting(false);
        }
      } catch {
        // Transient network error — next poll tick will retry.
      }
    }
    pollRef.current = poll;

    poll();
    const stopPolling = startJitteredPolling(poll, POLL_INTERVAL_MS, POLL_JITTER_MS);
    return () => {
      cancelled = true;
      stopPolling();
    };
  }, [joinCode]);

  useEffect(() => {
    const stopHeartbeat = startJitteredPolling(
      () => fetch(`/room/${joinCode}/heartbeat`, { method: "POST" }).catch(() => {}),
      HEARTBEAT_INTERVAL_MS,
      HEARTBEAT_JITTER_MS,
    );
    return stopHeartbeat;
  }, [joinCode]);

  // submitting is cleared from inside poll() above (batched with that
  // poll's own setData), not here in a `finally` -- see poll's comment.
  // The error path clears it immediately since nothing changed server-
  // side to wait for.
  async function handleSubmitGuess(guess: string) {
    setSubmitting(true);
    setActionError(null);
    try {
      const res = await fetch(`/room/${joinCode}/baseball/guess`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ guess }),
      });
      const json = await res.json();
      if (!res.ok) {
        setActionError(json.error ?? "제출에 실패했습니다");
        setSubmitting(false);
        return;
      }
      await pollRef.current();
    } catch {
      setActionError("네트워크 오류가 발생했습니다");
      setSubmitting(false);
    }
  }

  let content;

  if (!data) {
    content = <p className="text-sm text-zinc-400">불러오는 중...</p>;
  } else if (data.status === "KICKED") {
    content = <KickedNotice reason={data.reason ?? null} />;
  } else if (data.status === "LOBBY") {
    content = (
      <div className="flex w-full max-w-sm flex-col items-center gap-4">
        <p className="text-lg font-medium text-zinc-900">{nickname}님, 입장 완료</p>
        <p className="text-sm text-zinc-500">진행자가 게임을 시작하면 바로 보여드릴게요.</p>
        <div className="w-full rounded-lg border border-zinc-200 bg-white p-4 text-sm text-zinc-600">
          <p className="mb-2 font-semibold text-zinc-900">게임 방법</p>
          <ul className="list-disc space-y-1 pl-4">
            <li>참가자들이 돌아가며 순서대로 숫자를 추측합니다.</li>
            <li>내 차례가 되면 바로 숫자 입력창이 열리고, 제한 시간 안에 제출해야 합니다.</li>
            <li>
              자리 수가 모두 맞으면 스트라이크(S), 숫자는 있지만 자리가 다르면 볼(B), 전혀
              없으면 아웃(O)으로 알려줍니다.
            </li>
            <li>모든 숫자를 스트라이크로 맞히면 그 라운드에서 승리합니다.</li>
          </ul>
        </div>
      </div>
    );
  } else if (data.status === "QUESTION_OPEN") {
    content = (
      <div className="flex w-full max-w-sm flex-col gap-5">
        <p className="text-center text-lg font-medium text-zinc-500">
          라운드 {data.currentRoundIndex + 1} / {data.roundCount}
        </p>
        {data.roundStatus === "TURN_ACTIVE" && (
          <CountdownTimer
            expiresAt={data.turnExpiresAt}
            timeLimitSeconds={data.timeLimitSeconds}
          />
        )}
        <BaseballTurnBanner
          // turnExpiresAt is a fresh timestamp every single turn hand-off
          // (including the same participant getting the turn back, e.g.
          // solo play or a small group) -- round/nickname/status alone
          // can repeat identically between two consecutive turns, which
          // left a stale guess sitting in the keypad until "지우기" was
          // pressed by hand (reported bug: 전에 입력한 숫자가 그대로 남아있음).
          key={`${data.currentRoundIndex}-${data.currentTurnNickname}-${data.roundStatus}-${data.turnExpiresAt}`}
          isMyTurn={data.isMyTurn}
          currentTurnNickname={data.currentTurnNickname}
          roundStatus={data.roundStatus}
          roundWinnerNickname={
            data.roundResults.find((r) => r.roundIndex === data.currentRoundIndex)
              ?.winnerNickname ?? null
          }
          revealedAnswer={data.revealedAnswer}
          isLastRound={data.currentRoundIndex + 1 >= data.roundCount}
          digitCount={data.digitCount}
          turnExpiresAt={data.turnExpiresAt}
          onSubmitGuess={handleSubmitGuess}
          submitting={submitting}
          error={actionError}
        />
        <div>
          <p className="mb-2 text-sm font-medium text-zinc-500">시도 기록</p>
          <BaseballHistoryTable rows={data.guessHistory} />
        </div>
      </div>
    );
  } else {
    content = (
      <div className="flex w-full max-w-sm flex-col gap-4">
        <h1 className="text-center text-lg font-semibold text-zinc-900">
          게임이 종료되었습니다
        </h1>
        <BaseballWinnerBanner standings={data.finalStandings ?? []} />
      </div>
    );
  }

  const bgClassName =
    data && data.status === "QUESTION_OPEN"
      ? ATTEMPT_BACKGROUND_CLASS[
          getAttemptBackgroundState({
            isMyTurn: data.isMyTurn,
            roundStatus: data.roundStatus,
            openStatusValue: "TURN_ACTIVE",
          })
        ]
      : "bg-zinc-50";

  return (
    <div
      className={`relative flex flex-1 items-center justify-center overflow-hidden px-4 py-8 transition-colors duration-300 ${bgClassName}`}
    >
      <SafetyBackdrop />
      <div className="relative flex w-full flex-col items-center gap-4">
        <p className="text-sm text-zinc-400">{quizTitle}</p>
        {content}
      </div>
    </div>
  );
}
