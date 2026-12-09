"use client";

import { useEffect, useRef, useState } from "react";
import { SafetyBackdrop } from "@/components/SafetyBackdrop";
import { CountdownTimer } from "@/components/CountdownTimer";
import { formatDisplayExpression } from "@/lib/devilsPlan/format";
import {
  DevilsPlanHistoryTable,
  type DevilsPlanAttemptRow,
} from "@/components/devilsPlan/DevilsPlanHistoryTable";
import { DevilsPlanRevealedAnswersList } from "@/components/devilsPlan/DevilsPlanRevealedAnswersList";
import { getAttemptBackgroundState, ATTEMPT_BACKGROUND_CLASS } from "@/lib/participantBackground";
import { DevilsPlanAttemptBanner } from "./DevilsPlanAttemptBanner";
import { DevilsPlanWinnerBanner } from "./DevilsPlanWinnerBanner";
// Presenter-only component by directory, but a plain read-only React
// component -- reused here so the participant screen shows the SAME
// green/blue-highlighted 3x3 grid once ROUND_FINISHED, instead of the
// grid just disappearing (R: 참가자 개인화면에도 3x3 그림을 라운드 종료
// 후 다시 보여주고 색 구분해야 한다).
import { DevilsPlanLiveGrid } from "@/app/admin/(protected)/rooms/[roomId]/_components/devilsPlan/DevilsPlanLiveGrid";
import { KickedNotice } from "../KickedNotice";
import { startJitteredPolling } from "@/lib/jitteredPolling";

const HEARTBEAT_INTERVAL_MS = 15_000;
const HEARTBEAT_JITTER_MS = 1_500;
const POLL_INTERVAL_MS = 2_500;
const POLL_JITTER_MS = 400;

type RunStatus = "LOBBY" | "QUESTION_OPEN" | "FINISHED" | "KICKED";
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
  unsolvedCombos: { displayExpression: string; cellIndexOptions: number[][] }[];
  attemptHistory: DevilsPlanAttemptRow[];
  standings?: { participantId: string; nickname: string; totalPoints: number; rank: number }[];
  finalStandings?: { nickname: string; totalPoints: number; rank: number }[];
  // KICKED only.
  reason?: string | null;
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

  // submitting is cleared from INSIDE the poll that follows a
  // successful action, in the same tick as that poll's setData -- not
  // in the action's own `finally`. Clearing it in `finally` (the
  // previous shape) let the button's disabled state flip back to
  // false in whatever render cycle the action's own promise settled
  // in, which isn't guaranteed to be the same render as the poll's
  // setData landing: the "정답시도?"/"제출하기" button could briefly
  // repaint as enabled before the server state it's gated on
  // (roundStatus moving to CLAIMED, etc.) had actually arrived (R:
  // 버튼이 기능 동작 전에 다시 활성화 색상으로 보임). Routing the clear
  // through pollRef's own callback guarantees setSubmitting(false) is
  // always batched with the very setData that reflects this action's
  // own effect.
  async function runActionThenPoll(request: () => Promise<Response>, errorFallback: string) {
    setSubmitting(true);
    setActionError(null);
    try {
      const res = await request();
      const json = await res.json();
      if (!res.ok) {
        setActionError(json.error ?? errorFallback);
        setSubmitting(false);
        return;
      }
      await pollRef.current();
    } catch {
      setActionError("네트워크 오류가 발생했습니다");
      setSubmitting(false);
    }
  }

  function handleClaim() {
    return runActionThenPoll(
      () => fetch(`/room/${joinCode}/devils-plan/claim`, { method: "POST" }),
      "요청에 실패했습니다",
    );
  }

  function handleSubmit(cellIndices: number[]) {
    return runActionThenPoll(
      () =>
        fetch(`/room/${joinCode}/devils-plan/submit`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ cellIndices }),
        }),
      "제출에 실패했습니다",
    );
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
            <li>&quot;정답시도?&quot;를 먼저 누른 사람이 시도권을 가져갑니다(선착순).</li>
            <li>3x3판에서 숫자 3개를 순서대로 눌러 목표 숫자를 만들면 정답입니다.</li>
            <li>
              <strong>첫 번째로 누른 칸의 기호(+, -, ×, ÷)는 무시</strong>되고 숫자만 계산에
              쓰입니다.
            </li>
            <li>
              계산은 <strong>일반 수학 규칙(×, ÷를 먼저 계산)</strong>을 따릅니다.
            </li>
            <li>
              <strong>같은 숫자 3개를 순서만 바꿔서 만든 정답은 같은 정답으로 처리</strong>
              됩니다 — 중복으로 또 맞혀도 점수가 들어오지 않습니다.
            </li>
            <li>정답이면 점수를 얻고, 오답이거나 시간 초과면 감점됩니다.</li>
          </ul>
        </div>
      </div>
    );
  } else if (data.status === "QUESTION_OPEN" && data.terms) {
    content = (
      <div className="flex w-full max-w-sm flex-col gap-5">
        <div className="text-center">
          <p className="text-lg font-medium text-zinc-500">
            라운드 {data.currentRoundIndex + 1} / {data.roundCount}
          </p>
          <p className="mt-1 text-2xl font-bold text-zinc-900">목표: {data.targetNumber}</p>
          <p className="mt-1 text-base font-medium text-zinc-500">
            정답 {data.totalAnswerCount}개 중 {data.totalAnswerCount - data.remainingAnswerCount}개
            맞춤
          </p>
        </div>
        {data.roundStatus === "ROUND_FINISHED" && (
          <div className="flex flex-col items-center gap-1">
            <p className="text-base font-semibold text-zinc-900">라운드 종료</p>
            <p className="text-sm text-zinc-500">진행자가 다음으로 넘어가면 이어서 진행됩니다.</p>
          </div>
        )}
        {/* 라운드 종료 후엔 선택용 DevilsPlanGrid(DevilsPlanAttemptBanner
            내부) 대신 읍기 전용 하이라이트 그리드를 보여준다 -- 라운드
            진행 중엔 선택 그리드가 그 역할을 한다 (R: 참가자 화면에도
            3x3 그림을 라운드 종료 후 다시 보여줘야 함). */}
        {data.roundStatus === "ROUND_FINISHED" && (
          <DevilsPlanLiveGrid
            terms={data.terms}
            revealedCellSets={data.revealedCombos.flatMap((c) => c.cellIndexOptions)}
            unsolvedCellSets={data.unsolvedCombos.flatMap((c) => c.cellIndexOptions)}
          />
        )}
        {data.roundStatus === "ROUND_FINISHED" && data.unsolvedCombos.length > 0 && (
          <div className="w-full rounded-md border border-blue-200 bg-blue-50 px-4 py-3">
            <p className="mb-1.5 text-sm font-medium text-blue-800">못 맞힌 정답</p>
            <div className="flex flex-col gap-1">
              {data.unsolvedCombos.map((combo, i) => (
                <p key={i} className="text-base font-semibold text-blue-700">
                  {formatDisplayExpression(combo.displayExpression)} = {data.targetNumber}
                </p>
              ))}
            </div>
          </div>
        )}
        {data.roundStatus === "CLAIMED" && (
          <CountdownTimer
            expiresAt={data.claimExpiresAt}
            timeLimitSeconds={data.timeLimitSeconds}
          />
        )}
        <DevilsPlanAttemptBanner
          // claimExpiresAt is a fresh timestamp every single claim --
          // see BaseballParticipantClient/CubeParticipantClient's
          // identical fix for why round/holder/status alone isn't
          // always enough to force a remount. DevilsPlanAttemptBanner
          // also has its own internal belt-and-suspenders reset (see
          // its comment), so this is defense in depth, not the only fix.
          key={`${data.currentRoundIndex}-${data.holderNickname}-${data.roundStatus}-${data.claimExpiresAt}`}
          isMyTurn={data.isMyTurn}
          holderNickname={data.holderNickname}
          roundStatus={data.roundStatus}
          claimExpiresAt={data.claimExpiresAt}
          terms={data.terms}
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
