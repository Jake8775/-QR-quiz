"use client";

import { useEffect, useRef, useState } from "react";
import { SafetyBackdrop } from "@/components/SafetyBackdrop";
import { CountdownTimer } from "@/components/CountdownTimer";
import { CubeHistoryTable, type CubeAttemptRow } from "@/components/cubeGame/CubeHistoryTable";
import { getAttemptBackgroundState, ATTEMPT_BACKGROUND_CLASS } from "@/lib/participantBackground";
import { CubeAttemptBanner } from "./CubeAttemptBanner";
import { CubeProjectionView } from "./CubeProjectionView";
import { CubeWinnerBanner } from "./CubeWinnerBanner";
import { KickedNotice } from "../KickedNotice";
import { startJitteredPolling } from "@/lib/jitteredPolling";

const HEARTBEAT_INTERVAL_MS = 15_000;
const HEARTBEAT_JITTER_MS = 1_500;
const POLL_INTERVAL_MS = 2_500;
const POLL_JITTER_MS = 400;

type RunStatus = "LOBBY" | "QUESTION_OPEN" | "FINISHED" | "KICKED";
type RoundStatus = "OPEN" | "CLAIMED" | "ROUND_FINISHED" | "GAME_FINISHED";
type CubeMode = "MAX" | "MIN";

type CubeStateResponse = {
  status: RunStatus;
  isMyTurn: boolean;
  holderNickname: string | null;
  roundStatus: RoundStatus;
  claimExpiresAt: string | null;
  timeLimitSeconds: number;
  currentRoundIndex: number;
  roundCount: number;
  mode: CubeMode | null;
  frontView: number[][] | null;
  sideView: number[][] | null;
  topView: number[][] | null;
  attemptHistory: CubeAttemptRow[];
  revealedAnswer: number | null;
  finalStandings?: { nickname: string; totalPoints: number; rank: number }[];
  // KICKED only.
  reason?: string | null;
};

export function CubeParticipantClient({
  joinCode,
  quizTitle,
  nickname,
}: {
  joinCode: string;
  quizTitle: string;
  nickname: string;
}) {
  const [data, setData] = useState<CubeStateResponse | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const pollRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    let cancelled = false;

    async function poll() {
      try {
        const res = await fetch(`/room/${joinCode}/cube/state`);
        if (!res.ok) return;
        const json = (await res.json()) as CubeStateResponse;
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
  // poll's own setData), not here -- see poll's comment. The error
  // paths clear it immediately since nothing changed server-side to
  // wait for.
  async function handleClaim() {
    setSubmitting(true);
    setActionError(null);
    try {
      const res = await fetch(`/room/${joinCode}/cube/claim`, { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        setActionError(json.error ?? "요청에 실패했습니다");
        setSubmitting(false);
        return;
      }
      await pollRef.current();
    } catch {
      setActionError("네트워크 오류가 발생했습니다");
      setSubmitting(false);
    }
  }

  async function handleSubmit(value: number) {
    setSubmitting(true);
    setActionError(null);
    try {
      const res = await fetch(`/room/${joinCode}/cube/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ submittedValue: value }),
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
            <li>쌓여있는 큐브를 앞/옆/위에서 본 모습만 보고 개수를 맞힙니다.</li>
            <li>&quot;정답시도?&quot;를 먼저 누른 사람이 시도권을 가져갑니다(선착순).</li>
            <li>문제에 따라 맞힐 수 있는 &quot;최대 개수&quot; 또는 &quot;최소 개수&quot;가 다릅니다.</li>
            <li>
              오답이어도 그 문제는 끝나지 않습니다 — 감점되고 다시 누구나 시도할 수 있게
              풀립니다.
            </li>
            <li>누군가 정답을 맞혀야만 다음 문제로 넘어갑니다.</li>
          </ul>
        </div>
      </div>
    );
  } else if (data.status === "QUESTION_OPEN" && data.frontView && data.sideView && data.topView) {
    content = (
      <div className="flex w-full max-w-sm flex-col gap-5">
        <div className="text-center">
          <p className="text-lg font-medium text-zinc-500">
            라운드 {data.currentRoundIndex + 1} / {data.roundCount}
          </p>
          <p className="mt-1 text-xl font-bold text-zinc-900">
            {data.mode === "MAX" ? "최대 개수를 맞혀보세요" : "최소 개수를 맞혀보세요"}
          </p>
        </div>
        <CubeProjectionView
          frontView={data.frontView}
          sideView={data.sideView}
          topView={data.topView}
        />
        {data.roundStatus === "ROUND_FINISHED" && (
          <div className="flex flex-col items-center gap-1">
            <p className="text-base font-semibold text-zinc-900">라운드 종료</p>
            {data.revealedAnswer !== null && (
              <p className="text-lg font-bold text-blue-700">정답: {data.revealedAnswer}개</p>
            )}
            <p className="text-sm text-zinc-500">진행자가 다음으로 넘어가면 이어서 진행됩니다.</p>
          </div>
        )}
        {data.roundStatus === "CLAIMED" && (
          <CountdownTimer
            expiresAt={data.claimExpiresAt}
            timeLimitSeconds={data.timeLimitSeconds}
          />
        )}
        <CubeAttemptBanner
          // claimExpiresAt is a fresh timestamp every single claim
          // (including the same participant re-claiming) -- see
          // BaseballParticipantClient's identical fix for why
          // round/holder/status alone isn't always enough to force a
          // remount (reported bug: 전에 입력한 숫자가 그대로 남아있음).
          key={`${data.currentRoundIndex}-${data.holderNickname}-${data.roundStatus}-${data.claimExpiresAt}`}
          isMyTurn={data.isMyTurn}
          holderNickname={data.holderNickname}
          roundStatus={data.roundStatus}
          claimExpiresAt={data.claimExpiresAt}
          onClaim={handleClaim}
          onSubmit={handleSubmit}
          submitting={submitting}
          error={actionError}
        />
        <div>
          <p className="mb-2 text-sm font-medium text-zinc-500">시도 기록</p>
          <CubeHistoryTable rows={data.attemptHistory} />
        </div>
      </div>
    );
  } else {
    content = (
      <div className="flex w-full max-w-sm flex-col gap-4">
        <h1 className="text-center text-lg font-semibold text-zinc-900">
          게임이 종료되었습니다
        </h1>
        <CubeWinnerBanner standings={data.finalStandings ?? []} />
      </div>
    );
  }

  const bgClassName =
    data && data.status === "QUESTION_OPEN"
      ? ATTEMPT_BACKGROUND_CLASS[
          getAttemptBackgroundState({
            isMyTurn: data.isMyTurn,
            roundStatus: data.roundStatus,
            openStatusValue: "OPEN",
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
