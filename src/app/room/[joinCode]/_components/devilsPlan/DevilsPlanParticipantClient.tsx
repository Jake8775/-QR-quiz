"use client";

import { useEffect, useRef, useState } from "react";
import { SafetyBackdrop } from "@/components/SafetyBackdrop";
import { CountdownTimer } from "@/components/CountdownTimer";
import {
  DevilsPlanHistoryTable,
  type DevilsPlanAttemptRow,
} from "@/components/devilsPlan/DevilsPlanHistoryTable";
import { DevilsPlanLiveLeaderboard } from "@/components/devilsPlan/DevilsPlanLiveLeaderboard";
import { DevilsPlanRevealedAnswersList } from "@/components/devilsPlan/DevilsPlanRevealedAnswersList";
import { DevilsPlanAttemptBanner } from "./DevilsPlanAttemptBanner";
import { DevilsPlanWinnerBanner } from "./DevilsPlanWinnerBanner";

const HEARTBEAT_INTERVAL_MS = 15_000;
const POLL_INTERVAL_MS = 2_500;

type RunStatus = "LOBBY" | "QUESTION_OPEN" | "FINISHED";
type RoundStatus = "OPEN" | "CLAIMED" | "ROUND_FINISHED" | "GAME_FINISHED";
type Term = { operator: "+" | "-" | "*" | "/"; number: number };

type DevilsPlanStateResponse = {
  status: RunStatus;
  isMyTurn: boolean;
  holderNickname: string | null;
  roundStatus: RoundStatus;
  claimExpiresAt: string | null;
  timeLimitSeconds: number;
  currentRoundIndex: number;
  roundCount: number;
  terms: Term[] | null;
  targetNumber: number | null;
  totalAnswerCount: number;
  remainingAnswerCount: number;
  revealedCombos: {
    displayExpression: string;
    cellIndexOptions: number[][];
    foundByNickname: string | null;
  }[];
  attemptHistory: DevilsPlanAttemptRow[];
  standings?: { participantId: string; nickname: string; totalPoints: number }[];
  finalStandings?: { nickname: string; totalPoints: number }[];
};

export function DevilsPlanParticipantClient({
  joinCode,
  quizTitle,
  nickname,
}: {
  joinCode: string;
  quizTitle: string;
  nickname: string;
}) {
  const [data, setData] = useState<DevilsPlanStateResponse | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const pollRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    let cancelled = false;

    async function poll() {
      try {
        const res = await fetch(`/room/${joinCode}/devils-plan/state`);
        if (!res.ok) return;
        const json = (await res.json()) as DevilsPlanStateResponse;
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

  async function handleClaim() {
    setSubmitting(true);
    setActionError(null);
    try {
      const res = await fetch(`/room/${joinCode}/devils-plan/claim`, { method: "POST" });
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

  async function handleSubmit(cellIndices: number[]) {
    setSubmitting(true);
    setActionError(null);
    try {
      const res = await fetch(`/room/${joinCode}/devils-plan/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cellIndices }),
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
  } else if (data.status === "QUESTION_OPEN" && data.terms) {
    content = (
      <div className="flex w-full max-w-sm flex-col gap-5">
        <div className="text-center">
          <p className="text-sm text-zinc-500">
            라운드 {data.currentRoundIndex + 1} / {data.roundCount}
          </p>
          <p className="mt-1 text-2xl font-bold text-zinc-900">목표: {data.targetNumber}</p>
          <p className="text-xs text-zinc-400">
            정답 {data.totalAnswerCount}개 중 {data.remainingAnswerCount}개 남음
          </p>
        </div>
        {data.standings && <DevilsPlanLiveLeaderboard standings={data.standings} />}
        {data.roundStatus === "CLAIMED" && (
          <CountdownTimer
            expiresAt={data.claimExpiresAt}
            timeLimitSeconds={data.timeLimitSeconds}
          />
        )}
        <DevilsPlanAttemptBanner
          key={`${data.currentRoundIndex}-${data.holderNickname}-${data.roundStatus}`}
          isMyTurn={data.isMyTurn}
          holderNickname={data.holderNickname}
          roundStatus={data.roundStatus}
          terms={data.terms}
          revealedCombos={data.revealedCombos}
          onClaim={handleClaim}
          onSubmit={handleSubmit}
          submitting={submitting}
          error={actionError}
        />
        {data.targetNumber !== null && (
          <div>
            <p className="mb-2 text-sm font-medium text-zinc-500">맞힌 정답</p>
            <DevilsPlanRevealedAnswersList
              targetNumber={data.targetNumber}
              revealedCombos={data.revealedCombos}
            />
          </div>
        )}
        <div>
          <p className="mb-2 text-sm font-medium text-zinc-500">시도 기록</p>
          <DevilsPlanHistoryTable rows={data.attemptHistory} />
        </div>
      </div>
    );
  } else {
    content = (
      <div className="flex w-full max-w-sm flex-col gap-4">
        <h1 className="text-center text-lg font-semibold text-zinc-900">
          게임이 종료되었습니다
        </h1>
        <DevilsPlanWinnerBanner standings={data.finalStandings ?? []} />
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
