"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { CubeGeneratedRound, CubeMode } from "@/lib/cubeGame/generateRound";
import { cubeSetupSchema, type CubeSetupInput } from "@/lib/validation/cubeGame";
import { generateCubeRoundAction, createCubeRoomAction } from "../../cube-actions";
import { CubeProjectionPreview } from "./CubeProjectionPreview";

type Step = "SETTINGS" | "ROUNDS" | "REVIEW";
type DraftRound = CubeGeneratedRound & { mode: CubeMode };

// Same 3-step wizard shape as DevilsPlanRoomSetupForm (SETTINGS ->
// ROUNDS(새로고침/확정 반복) -> REVIEW). Differences: cubeSize is a
// room-wide setting chosen once in SETTINGS (not per round), each
// round's MAX/MIN mode is chosen by the presenter right before
// generating that round, and correctAnswer is never rendered anywhere
// in this wizard (R4) even though it travels inside confirmedRounds'
// client state so the final commit can send it along.
export function CubeRoomSetupForm() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("SETTINGS");

  const [topic, setTopic] = useState("");
  const [cubeSize, setCubeSize] = useState(3);
  const [roundCount, setRoundCount] = useState(3);
  const [timeLimitSeconds, setTimeLimitSeconds] = useState(30);
  const [correctPoints, setCorrectPoints] = useState(100);
  const [wrongPoints, setWrongPoints] = useState(50);
  const [answerVisibleToPresenter, setAnswerVisibleToPresenter] = useState(true);
  const [teamMode, setTeamMode] = useState(false);
  const [groupCount, setGroupCount] = useState(4);

  const [confirmedRounds, setConfirmedRounds] = useState<DraftRound[]>([]);
  const [draftMode, setDraftMode] = useState<CubeMode>("MAX");
  const [draftRound, setDraftRound] = useState<DraftRound | null>(null);
  const [generating, setGenerating] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const curRoundIndex = confirmedRounds.length;
  const allRoundsConfirmed = confirmedRounds.length >= roundCount;

  async function handleRefresh() {
    setGenerating(true);
    setError(null);
    try {
      const result = await generateCubeRoundAction(cubeSize, draftMode);
      if (!result.success) {
        setError(result.error);
        return;
      }
      setDraftRound({ ...result.round, mode: draftMode });
    } finally {
      setGenerating(false);
    }
  }

  function handleConfirmRound() {
    if (!draftRound) return;
    if (confirmedRounds.length >= roundCount) return;
    setConfirmedRounds((prev) => [...prev, draftRound]);
    setDraftRound(null);
  }

  function handleDeleteRound(index: number) {
    setConfirmedRounds((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleCreateRoom() {
    if (saving) return;
    setError(null);

    const input: CubeSetupInput = {
      topic,
      cubeSize,
      roundCount,
      timeLimitSeconds,
      correctPoints,
      wrongPoints,
      answerVisibleToPresenter,
      teamMode,
      groupCount: teamMode ? groupCount : undefined,
      rounds: confirmedRounds.map((r) => ({
        mode: r.mode,
        frontView: r.frontView,
        sideView: r.sideView,
        topView: r.topView,
        correctAnswer: r.correctAnswer,
      })),
    };
    const clientCheck = cubeSetupSchema.safeParse(input);
    if (!clientCheck.success) {
      setError(clientCheck.error.issues[0]?.message ?? "입력값을 확인해주세요");
      return;
    }

    setSaving(true);
    const result = await createCubeRoomAction(input);
    setSaving(false);

    if (!result.success) {
      setError(result.error);
      return;
    }
    router.push(`/admin/rooms/${result.roomId}`);
  }

  if (step === "SETTINGS") {
    return (
      <div className="mx-auto max-w-2xl px-4 py-8">
        <h1 className="mb-6 text-lg font-semibold text-zinc-900">
          큐브 공간지각 방 만들기 — 설정
        </h1>

        <div className="flex flex-col gap-4">
          <label className="flex flex-col gap-1">
            <span className="text-sm text-zinc-700">게임 주제</span>
            <input
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="예: 큐브 공간지각"
              className="rounded-md border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-500"
            />
          </label>

          <div className="flex flex-col gap-1">
            <span className="text-sm text-zinc-700">개인전 / 팀전</span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setTeamMode(false)}
                className={`rounded-md border px-4 py-2 text-sm font-medium transition-colors ${
                  !teamMode
                    ? "border-zinc-900 bg-zinc-900 text-white"
                    : "border-zinc-300 text-zinc-700 hover:bg-zinc-100"
                }`}
              >
                개인전
              </button>
              <button
                type="button"
                onClick={() => setTeamMode(true)}
                className={`rounded-md border px-4 py-2 text-sm font-medium transition-colors ${
                  teamMode
                    ? "border-zinc-900 bg-zinc-900 text-white"
                    : "border-zinc-300 text-zinc-700 hover:bg-zinc-100"
                }`}
              >
                팀전
              </button>
            </div>
            {teamMode && (
              <span className="text-xs text-zinc-400">
                팀전에서는 개인 순위와 함께 팀 평균 점수도 보여줍니다
              </span>
            )}
          </div>

          {teamMode && (
            <label className="flex flex-col gap-1">
              <span className="text-sm text-zinc-700">조 개수</span>
              <input
                type="number"
                min={2}
                max={20}
                value={groupCount}
                onChange={(e) => setGroupCount(Number(e.target.value))}
                className="w-24 rounded-md border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-500"
              />
            </label>
          )}

          <div className="flex flex-col gap-1">
            <span className="text-sm text-zinc-700">큐브 크기 (방 전체 공통)</span>
            <div className="flex gap-2">
              {[2, 3, 4, 5].map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => setCubeSize(size)}
                  className={`rounded-md border px-4 py-2 text-sm font-medium transition-colors ${
                    cubeSize === size
                      ? "border-zinc-900 bg-zinc-900 text-white"
                      : "border-zinc-300 text-zinc-700 hover:bg-zinc-100"
                  }`}
                >
                  {size} x {size} x {size}
                </button>
              ))}
            </div>
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-sm text-zinc-700">라운드 수</span>
            <input
              type="number"
              min={1}
              max={10}
              value={roundCount}
              onChange={(e) =>
                setRoundCount(Math.max(1, Math.min(10, Number(e.target.value))))
              }
              className="w-24 rounded-md border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-500"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-sm text-zinc-700">정답시도 제한 시간(초)</span>
            <input
              type="number"
              min={5}
              max={60}
              value={timeLimitSeconds}
              onChange={(e) => setTimeLimitSeconds(Number(e.target.value))}
              className="w-24 rounded-md border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-500"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-sm text-zinc-700">정답 점수</span>
            <input
              type="number"
              min={1}
              max={10000}
              value={correctPoints}
              onChange={(e) => setCorrectPoints(Number(e.target.value))}
              className="w-24 rounded-md border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-500"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-sm text-zinc-700">오답/시간초과 감점</span>
            <input
              type="number"
              min={1}
              max={10000}
              value={wrongPoints}
              onChange={(e) => setWrongPoints(Number(e.target.value))}
              className="w-24 rounded-md border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-500"
            />
            <span className="text-xs text-zinc-400">숫자만 입력, 제출 시 감점으로 적용됩니다</span>
          </label>

          <div className="flex flex-col gap-1">
            <span className="text-sm text-zinc-700">진행자 화면에 정답 표시</span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setAnswerVisibleToPresenter(true)}
                className={`rounded-md border px-4 py-2 text-sm font-medium transition-colors ${
                  answerVisibleToPresenter
                    ? "border-zinc-900 bg-zinc-900 text-white"
                    : "border-zinc-300 text-zinc-700 hover:bg-zinc-100"
                }`}
              >
                바로 보기
              </button>
              <button
                type="button"
                onClick={() => setAnswerVisibleToPresenter(false)}
                className={`rounded-md border px-4 py-2 text-sm font-medium transition-colors ${
                  !answerVisibleToPresenter
                    ? "border-zinc-900 bg-zinc-900 text-white"
                    : "border-zinc-300 text-zinc-700 hover:bg-zinc-100"
                }`}
              >
                숨기기
              </button>
            </div>
            <span className="text-xs text-zinc-400">
              {answerVisibleToPresenter
                ? "진행 중에도 진행자 화면에 정답이 바로 보입니다"
                : "참가자가 맞히거나 라운드가 끝나야 진행자 화면에 정답이 공개됩니다"}
            </span>
          </div>
        </div>

        {error && (
          <p className="mt-4 rounded-md bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>
        )}

        <button
          type="button"
          onClick={() => {
            setError(null);
            if (!topic.trim()) {
              setError("주제를 입력해주세요");
              return;
            }
            setConfirmedRounds([]);
            setDraftRound(null);
            setStep("ROUNDS");
          }}
          className="mt-6 rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-zinc-800"
        >
          다음
        </button>
      </div>
    );
  }

  if (step === "ROUNDS") {
    return (
      <div className="mx-auto max-w-2xl px-4 py-8">
        <h1 className="mb-2 text-lg font-semibold text-zinc-900">
          라운드 {curRoundIndex + 1} / {roundCount} 준비
        </h1>
        <p className="mb-6 text-sm text-zinc-500">
          모드를 고르고 새로고침을 눌러 문제를 생성하세요. 괜찮으면 확정해주세요. 몇 번이든 다시
          생성할 수 있습니다.
        </p>

        {confirmedRounds.length > 0 && (
          <div className="mb-6 flex flex-col gap-1">
            {confirmedRounds.map((r, i) => (
              <div
                key={i}
                className="flex items-center justify-between gap-2 text-sm text-zinc-500"
              >
                <span>라운드 {i + 1} 확정됨 — 모드 {r.mode === "MAX" ? "최대" : "최소"}</span>
                <button
                  type="button"
                  onClick={() => handleDeleteRound(i)}
                  className="text-xs text-red-500 underline hover:text-red-700"
                >
                  삭제
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-4">
            <label className="flex items-center gap-2 text-sm text-zinc-700">
              <input
                type="radio"
                name="mode"
                checked={draftMode === "MAX"}
                onChange={() => {
                  setDraftMode("MAX");
                  setDraftRound(null);
                }}
              />
              최대 개수
            </label>
            <label className="flex items-center gap-2 text-sm text-zinc-700">
              <input
                type="radio"
                name="mode"
                checked={draftMode === "MIN"}
                onChange={() => {
                  setDraftMode("MIN");
                  setDraftRound(null);
                }}
              />
              최소 개수
            </label>
          </div>

          <button
            type="button"
            onClick={handleRefresh}
            disabled={generating}
            className="self-start rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-50"
          >
            {generating ? "생성 중..." : "새로고침"}
          </button>

          {draftRound && (
            <CubeProjectionPreview
              frontView={draftRound.frontView}
              sideView={draftRound.sideView}
              topView={draftRound.topView}
            />
          )}
        </div>

        {error && (
          <p className="mt-4 rounded-md bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>
        )}

        <div className="mt-6 flex gap-2">
          <button
            type="button"
            onClick={handleConfirmRound}
            disabled={!draftRound || allRoundsConfirmed}
            className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-50"
          >
            이 라운드 확정
          </button>
          {allRoundsConfirmed && (
            <button
              type="button"
              onClick={() => setStep("REVIEW")}
              className="rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-100"
            >
              모든 라운드 확정 완료 → 다음
            </button>
          )}
        </div>
      </div>
    );
  }

  // REVIEW
  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <h1 className="mb-6 text-lg font-semibold text-zinc-900">최종 확인</h1>

      <div className="flex flex-col gap-2">
        {confirmedRounds.map((r, i) => (
          <div key={i} className="rounded-md border border-zinc-200 px-4 py-3">
            <p className="font-medium text-zinc-900">라운드 {i + 1}</p>
            <p className="text-sm text-zinc-500">모드: {r.mode === "MAX" ? "최대 개수" : "최소 개수"}</p>
          </div>
        ))}
      </div>
      <p className="mt-2 text-center text-xs font-medium text-amber-600">
        {answerVisibleToPresenter
          ? "진행자 화면에는 정답이 바로 공개됩니다"
          : "진행자 화면에도 정답은 공개되지 않습니다"}
      </p>

      {error && (
        <p className="mt-4 rounded-md bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>
      )}

      <div className="mt-6 flex gap-2">
        <button
          type="button"
          onClick={() => setStep("ROUNDS")}
          className="rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-100"
        >
          돌아가기
        </button>
        <button
          type="button"
          onClick={handleCreateRoom}
          disabled={saving}
          className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-50"
        >
          {saving ? "생성 중..." : "방 생성"}
        </button>
      </div>
    </div>
  );
}
