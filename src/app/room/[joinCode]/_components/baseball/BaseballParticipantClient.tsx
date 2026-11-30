"use client";

import { useEffect, useRef, useState } from "react";
import { SafetyBackdrop } from "@/components/SafetyBackdrop";
import { BaseballHistoryTable, type BaseballGuessRow } from "@/components/baseball/BaseballHistoryTable";
import { BaseballTurnBanner } from "./BaseballTurnBanner";
import { BaseballWinnerBanner } from "./BaseballWinnerBanner";

const HEARTBEAT_INTERVAL_MS = 15_000;
const POLL_INTERVAL_MS = 2_500;

type RunStatus = "LOBBY" | "QUESTION_OPEN" | "FINISHED";
type RoundStatus = "WAITING_TURN" | "TURN_ACTIVE" | "ROUND_FINISHED" | "GAME_FINISHED";

type BaseballStateResponse = {
  status: RunStatus;
  isMyTurn: boolean;
  currentTurnNickname: string | null;
  roundStatus: RoundStatus;
  turnExpiresAt: string | null;
  digitCount: number;
  currentRoundIndex: number;
  roundCount: number;
  guessHistory: BaseballGuessRow[];
  roundResults: { roundIndex: number; winnerNickname: string | null }[];
  finalStandings?: { nickname: string; roundWins: number }[];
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
        if (!cancelled) setData(json);
      } catch {
        // Transient network error — next poll tick will retry.
      }
    }
    pollRef.current = poll;

    poll();
    const interval = setInterval(poll, POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [joinCode]);

  useEffect(() => {
    const interval = setInterval(() => {
      fetch(`/room/${joinCode}/heartbeat`, { method: "POST" }).catch(() => {});
    }, HEARTBEAT_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [joinCode]);

  async function handleClaimTurn() {
    setSubmitting(true);
    setActionError(null);
    try {
      const res = await fetch(`/room/${joinCode}/baseball/claim-turn`, { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        setActionError(json.error ?? "요청에 실패했습니다");
        return;
      }
      await pollRef.current();
    } catch {
      setActionError("네트워크 오류가 발생했습니다");
    } finally {
      setSubmitting(false);
    }
  }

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
        return;
      }
      await pollRef.current();
    } catch {
      setActionError("네트워크 오류가 발생했습니다");
    } finally {
      setSubmitting(false);
    }
  }

  let content;

  if (!data) {
    content = <p className="text-sm text-zinc-400">불러오는 중...</p>;
  } else if (data.status === "LOBBY") {
    content = (
      <div className="flex flex-col items-center gap-2">
        <p className="text-lg font-medium text-zinc-900">{nickname}님, 입장 완료</p>
        <p className="text-sm text-zinc-500">진행자가 게임을 시작하면 바로 보여드릴게요.</p>
      </div>
    );
  } else if (data.status === "QUESTION_OPEN") {
    content = (
      <div className="flex w-full max-w-sm flex-col gap-5">
        <p className="text-center text-sm text-zinc-500">
          라운드 {data.currentRoundIndex + 1} / {data.roundCount}
        </p>
        <BaseballTurnBanner
          key={`${data.currentRoundIndex}-${data.currentTurnNickname}-${data.roundStatus}`}
          isMyTurn={data.isMyTurn}
          currentTurnNickname={data.currentTurnNickname}
          roundStatus={data.roundStatus}
          turnExpiresAt={data.turnExpiresAt}
          digitCount={data.digitCount}
          onClaimTurn={handleClaimTurn}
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

  return (
    <div className="relative flex flex-1 items-center justify-center overflow-hidden bg-zinc-50 px-4 py-8">
      <SafetyBackdrop />
      <div className="relative flex w-full flex-col items-center gap-4">
        <p className="text-sm text-zinc-400">{quizTitle}</p>
        {content}
      </div>
    </div>
  );
}
