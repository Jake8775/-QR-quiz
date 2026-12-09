"use client";

import { useEffect, useRef, useState } from "react";
import { SafetyBackdrop } from "@/components/SafetyBackdrop";
import { CountdownTimer } from "@/components/CountdownTimer";
import { MathTowerHistoryTable, type MathTowerAttemptRow } from "@/components/mathTower/MathTowerHistoryTable";
import { MathTowerRevealedAnswersList } from "@/components/mathTower/MathTowerRevealedAnswersList";
import { MathTowerAttemptBanner } from "./MathTowerAttemptBanner";
import { MathTowerWinnerBanner } from "./MathTowerWinnerBanner";
import { MathTowerTeamWinnerBanner } from "./MathTowerTeamWinnerBanner";
// Presenter-only component by directory, but a plain read-only React
// component -- reused here so the block pool reappears (초록=내가 맞춤,
// 파란=내가 못맞춤) once ROUND_FINISHED instead of just disappearing
// (R: 수식의탑도 블록을 라운드 종료 후 다시 보여줘야 된다).
import { MathTowerLiveBlocks } from "@/app/admin/(protected)/rooms/[roomId]/_components/mathTower/MathTowerLiveBlocks";
import { KickedNotice } from "../KickedNotice";
import { startJitteredPolling } from "@/lib/jitteredPolling";

const HEARTBEAT_INTERVAL_MS = 15_000;
const HEARTBEAT_JITTER_MS = 1_500;
const POLL_INTERVAL_MS = 2_500;
const POLL_JITTER_MS = 400;

type RunStatus = "LOBBY" | "QUESTION_OPEN" | "FINISHED" | "KICKED";
type RoundStatus = "OPEN" | "ROUND_FINISHED" | "GAME_FINISHED";
type Block = { operator: "+" | "-" | "*" | "/"; number: number };
type MathTowerTeamTotal = { groupId: string; name: string; totalPoints: number; rank: number };

type MathTowerStateResponse = {
  status: RunStatus;
  isTeamMode: boolean;
  myGroupId: string | null;
  roundStatus: RoundStatus;
  roundOpenedAt: string | null;
  timeLimitSeconds: number;
  currentRoundIndex: number;
  roundCount: number;
  blocks: Block[] | null;
  layerCount: number | null;
  targetNumber: number | null;
  totalAnswerCount: number;
  mySolvedCount: number;
  mySolvedCombos: { displayExpression: string }[];
  allSolved: boolean;
  // solved: whether THIS viewer (or their team) personally got this
  // combo right -- scoped per-participant, unlike the shared presenter
  // screen (R: 참가자마다 맞추고 못맞춘게 다르니까 진행자 화면이 아니라
  // 참가자 화면에서만 색 구분).
  allCombos: { displayExpression: string; solved: boolean; blockIndexOptions: number[][] }[];
  attemptHistory: MathTowerAttemptRow[];
  standings?: { participantId: string; nickname: string; totalPoints: number; rank: number }[];
  teamTotals?: MathTowerTeamTotal[];
  finalStandings?: { nickname: string; totalPoints: number; rank: number }[];
  finalTeamTotals?: MathTowerTeamTotal[];
  // KICKED only.
  reason?: string | null;
};

export function MathTowerParticipantClient({
  joinCode,
  quizTitle,
  nickname,
}: {
  joinCode: string;
  quizTitle: string;
  nickname: string;
}) {
  const [data, setData] = useState<MathTowerStateResponse | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [resultNotice, setResultNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const pollRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    let cancelled = false;

    async function poll() {
      try {
        const res = await fetch(`/room/${joinCode}/math-tower/state`);
        if (!res.ok) return;
        const json = (await res.json()) as MathTowerStateResponse;
        if (!cancelled) {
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

  async function handleSubmit(blockIndices: number[]) {
    setSubmitting(true);
    setActionError(null);
    setResultNotice(null);
    try {
      const res = await fetch(`/room/${joinCode}/math-tower/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ blockIndices }),
      });
      const json = await res.json();
      if (!res.ok) {
        setActionError(json.error ?? "제출에 실패했습니다");
        setSubmitting(false);
        return;
      }
      if (json.isDuplicate) {
        setResultNotice(
          data?.isTeamMode ? "이미 우리 팀이 맞힌 정답입니다" : "이미 맞힌 정답입니다",
        );
      } else if (json.isCorrect) {
        setResultNotice(`정답! +${json.pointsDelta}점`);
      } else {
        setResultNotice(`오답 ${json.pointsDelta}점`);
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
            <li>
              누구든 바로 블록을 선택해서 제출할 수 있습니다 — 여러 명이 동시에 시도할 수
              있어요.
            </li>
            <li>목표층수만큼 블록을 순서대로 눌러 쌓으면 수식이 완성됩니다.</li>
            <li>
              <strong>가장 먼저 누른 블록의 기호(+, -, ×, ÷)는 무시</strong>되고 숫자만
              계산에 쓰입니다.
            </li>
            <li>
              계산은 <strong>일반 수학 규칙(×, ÷를 먼저 계산)</strong>을 따릅니다.
            </li>
            <li>
              <strong>같은 정답을 두 번 맞히는 건 의미가 없습니다</strong> — 자신이(팀전에선
              같은 팀이) 이미 맞힌 조합을 다시 제출하면 무효 처리됩니다.
            </li>
            <li>정답이면 빠를수록 더 높은 점수를, 오답이면 감점됩니다.</li>
            {data.isTeamMode && (
              <li>
                팀전에서는 같은 팀원이 맞춘 정답도 함께 보이고, 개인 점수 없이 팀 전체가
                점수를 공유합니다.
              </li>
            )}
          </ul>
        </div>
      </div>
    );
  } else if (data.status === "QUESTION_OPEN" && data.blocks && data.layerCount !== null) {
    const deadline = data.roundOpenedAt
      ? new Date(
          new Date(data.roundOpenedAt).getTime() + data.timeLimitSeconds * 1000,
        ).toISOString()
      : null;
    const solvedCombos = data.mySolvedCombos;
    const solvedLabel = data.isTeamMode ? "우리 팀이 맞춘 정답" : "내가 맞춘 정답";
    const emptyLabel = data.isTeamMode
      ? "아직 우리 팀이 맞힌 정답이 없습니다."
      : "아직 맞힌 정답이 없습니다.";

    content = (
      <div className="flex w-full max-w-sm flex-col gap-5">
        <div className="text-center">
          <p className="text-lg font-medium text-zinc-500">
            라운드 {data.currentRoundIndex + 1} / {data.roundCount} — 목표층수 {data.layerCount}층
          </p>
          <p className="mt-1 text-2xl font-bold text-zinc-900">목표: {data.targetNumber}</p>
          <p className="mt-1 text-base font-medium text-zinc-500">
            정답 {data.totalAnswerCount}개 중 {solvedCombos.length}개 맞춤
          </p>
        </div>

        {data.roundStatus === "OPEN" && (
          <CountdownTimer expiresAt={deadline} timeLimitSeconds={data.timeLimitSeconds} />
        )}

        {data.roundStatus === "ROUND_FINISHED" && (
          <div className="flex flex-col items-center gap-1">
            <p className="text-base font-semibold text-zinc-900">라운드 종료</p>
            <p className="text-sm text-zinc-500">진행자가 다음으로 넘어가면 이어서 진행됩니다.</p>
          </div>
        )}
        {/* 라운드 종료 후엔 선택용 블록 목록(MathTowerAttemptBanner 내부,
            OPEN 전용) 대신 읍기 전용 하이라이트 블록 풀을 본인 기준
            (초록=내가 맞춤/파란=내가 못맞춤)으로 다시 보여준다 (R: 수식의탑도
            블록을 라운드 종료 후 다시 보여줘야 된다). */}
        {data.roundStatus === "ROUND_FINISHED" && (
          <MathTowerLiveBlocks
            blocks={data.blocks}
            solvedBlockIndices={data.allCombos
              .filter((c) => c.solved)
              .flatMap((c) => c.blockIndexOptions.flat())}
            unsolvedBlockIndices={data.allCombos
              .filter((c) => !c.solved)
              .flatMap((c) => c.blockIndexOptions.flat())}
          />
        )}
        {data.roundStatus === "ROUND_FINISHED" && data.allCombos.length > 0 && (
          <div>
            <p className="mb-2 text-sm font-medium text-zinc-500">이번 라운드 전체 정답</p>
            <MathTowerRevealedAnswersList
              targetNumber={data.targetNumber ?? 0}
              combos={data.allCombos}
              emptyLabel="정답이 없습니다."
            />
          </div>
        )}

        {data.roundStatus === "OPEN" && (
          <MathTowerAttemptBanner
            key={`${data.currentRoundIndex}-${data.roundStatus}-${data.roundOpenedAt}`}
            roundStatus={data.roundStatus}
            layerCount={data.layerCount}
            blocks={data.blocks}
            allSolved={data.allSolved}
            onSubmit={handleSubmit}
            submitting={submitting}
            error={actionError}
          />
        )}
        {resultNotice && (
          <p className="text-center text-sm font-medium text-zinc-700">{resultNotice}</p>
        )}

        {data.targetNumber !== null && (
          <div>
            <p className="mb-2 text-sm font-medium text-zinc-500">{solvedLabel}</p>
            <MathTowerRevealedAnswersList
              targetNumber={data.targetNumber}
              combos={solvedCombos}
              emptyLabel={emptyLabel}
            />
          </div>
        )}

        {/* Withheld until the round ends -- unlike the other 3 brain
            games, math-tower's combos never get consumed, so a shared
            "시도 기록" showing OTHER participants'/teams' own correct
            expressions would let anyone just copy one for free points
            (R: 라운드가 종료되면 공개). mySolvedCombos above is always
            safe mid-round since it only ever shows the viewer's own
            (or own team's) submissions. */}
        {data.roundStatus === "ROUND_FINISHED" && (
          <div>
            <p className="mb-2 text-sm font-medium text-zinc-500">시도 기록</p>
            <MathTowerHistoryTable rows={data.attemptHistory} />
          </div>
        )}
      </div>
    );
  } else {
    content = (
      <div className="flex w-full max-w-sm flex-col gap-4">
        <h1 className="text-center text-lg font-semibold text-zinc-900">
          게임이 종료되었습니다
        </h1>
        {data.isTeamMode ? (
          <MathTowerTeamWinnerBanner
            teamTotals={data.finalTeamTotals ?? []}
            myGroupId={data.myGroupId}
          />
        ) : (
          <MathTowerWinnerBanner standings={data.finalStandings ?? []} />
        )}
      </div>
    );
  }

  return (
    <div className="relative flex flex-1 items-center justify-center overflow-hidden bg-zinc-50 px-4 py-8 transition-colors duration-300">
      <SafetyBackdrop />
      <div className="relative flex w-full flex-col items-center gap-4">
        <p className="text-sm text-zinc-400">{quizTitle}</p>
        {content}
      </div>
    </div>
  );
}
