"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { CubeGeneratedRound, CubeMode } from "@/lib/cubeGame/generateRound";
import { cubeSetupSchema, type CubeSetupInput } from "@/lib/validation/cubeGame";
import {
  generateCubeRoundAction,
  recomputeCubeAnswerAction,
  createCubeRoomAction,
} from "../../cube-actions";
import { TeamModeToggle } from "../../_components/TeamModeToggle";
import { GroupCountField } from "../../_components/GroupCountField";
import { CubeProjectionPreview } from "./CubeProjectionPreview";

type Step = "SETTINGS" | "ROUNDS" | "REVIEW";
type DraftRound = CubeGeneratedRound & { mode: CubeMode; cubeSize: number };

// Same 3-step wizard shape as DevilsPlanRoomSetupForm (SETTINGS ->
// ROUNDS(새로고침/확정 반복) -> REVIEW). cubeSize is chosen PER ROUND now
// (R: 매 라운드 문제 만들 때마다 큐브 크기를 바꿀 수 있게, 기본값 3x3x3), same
// UX as math-tower's per-round layerCount -- not a room-wide SETTINGS
// value anymore. Each round's MAX/MIN mode is chosen by the presenter
// right before generating that round, and correctAnswer is never
// rendered anywhere in this wizard unless the presenter opts into
// showing it via the "진행자 화면에 정답 표시" toggle below, even though it
// always travels inside confirmedRounds' client state so the final
// commit can send it along.
export function CubeRoomSetupForm() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("SETTINGS");

  const [topic, setTopic] = useState("");
  const [roundCount, setRoundCount] = useState(3);
  const [timeLimitSeconds, setTimeLimitSeconds] = useState(30);
  const [correctPoints, setCorrectPoints] = useState(100);
  const [wrongPoints, setWrongPoints] = useState(50);
  // Controls only the "새로고침" preview below (showAnswers on
  // CubeProjectionPreview) -- purely client-side, never sent to
  // createCubeRoomAction. The live in-game dashboard always hides the
  // correct answer until ROUND_FINISHED regardless of this (see
  // cube/status/route.ts).
  const [answerVisibleToPresenter, setAnswerVisibleToPresenter] = useState(true);
  const [teamMode, setTeamMode] = useState(false);
  const [groupCount, setGroupCount] = useState(4);

  const [confirmedRounds, setConfirmedRounds] = useState<DraftRound[]>([]);
  const [draftMode, setDraftMode] = useState<CubeMode>("MAX");
  const [draftCubeSize, setDraftCubeSize] = useState(3);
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
      const result = await generateCubeRoundAction(draftCubeSize, draftMode);
      if (!result.success) {
        setError(result.error);
        return;
      }
      setDraftRound({ ...result.round, mode: draftMode, cubeSize: draftCubeSize });
    } finally {
      setGenerating(false);
    }
  }

  // Mode toggle (최대/최소) must keep the SAME cube and only re-derive
  // correctAnswer -- previously this called setDraftRound(null), which
  // discarded the whole shape and forced a brand-new random cube on the
  // next "문제 생성" click (R: 최대/최소 바꾸면 큐브가 사라지는 버그). If
  // there's no draft yet, there's nothing to recompute -- just flip the
  // mode for the next generation.
  async function handleModeChange(mode: CubeMode) {
    setDraftMode(mode);
    if (!draftRound) return;
    setGenerating(true);
    setError(null);
    try {
      const result = await recomputeCubeAnswerAction(
        draftRound.frontView,
        draftRound.sideView,
        draftRound.topView,
        draftRound.cubeSize,
        mode,
      );
      if (!result.success) {
        setError(result.error);
        return;
      }
      setDraftRound({ ...draftRound, mode, correctAnswer: result.correctAnswer });
    } finally {
      setGenerating(false);
    }
  }

  function handleConfirmRound() {
    if (!draftRound) return;
    // The roundCount check must happen INSIDE the updater (against prev,
    // not the outer confirmedRounds.length) -- a double-fired click (some
    // browsers/trackpads can dispatch one physical click as two click
    // events) would otherwise read the same stale length twice, pass the
    // guard both times, and append draftRound twice in one go, silently
    // completing all rounds from a single round's click (R: 라운드 확정을
    // 한 번 눌렀는데 모든 라운드가 확정됨).
    setConfirmedRounds((prev) => (prev.length >= roundCount ? prev : [...prev, draftRound]));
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
      roundCount,
      timeLimitSeconds,
      correctPoints,
      wrongPoints,
      teamMode,
      groupCount: teamMode ? groupCount : undefined,
      rounds: confirmedRounds.map((r) => ({
        mode: r.mode,
        cubeSize: r.cubeSize,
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

          <TeamModeToggle
            value={teamMode}
            onChange={setTeamMode}
            teamNote="팀전에서는 개인 순위와 함께 팀 평균 점수도 보여줍니다"
          />

          <GroupCountField teamMode={teamMode} value={groupCount} onChange={setGroupCount} />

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
                ? "문제 생성 시 정답이 바로 보입니다"
                : "문제 생성 시 정답이 숨겨집니다 (라운드 확정 여부와는 무관합니다)"}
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
          모드를 고르고 문제 생성을 눌러 문제를 만드세요. 괜찮으면 확정해주세요. 몇 번이든 다시
          생성할 수 있습니다.
        </p>

        {confirmedRounds.length > 0 && (
          <div className="mb-6 flex flex-col gap-1">
            {confirmedRounds.map((r, i) => (
              <div
                key={i}
                className="flex items-center justify-between gap-2 text-sm text-zinc-500"
              >
                <span>
                  라운드 {i + 1} 확정됨 — 모드 {r.mode === "MAX" ? "최대" : "최소"}, {r.cubeSize}x
                  {r.cubeSize}x{r.cubeSize}
                </span>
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
                onChange={() => handleModeChange("MAX")}
              />
              최대 개수
            </label>
            <label className="flex items-center gap-2 text-sm text-zinc-700">
              <input
                type="radio"
                name="mode"
                checked={draftMode === "MIN"}
                onChange={() => handleModeChange("MIN")}
              />
              최소 개수
            </label>
          </div>

          <div className="flex flex-col gap-1">
            <span className="text-sm text-zinc-700">이 라운드의 큐브 크기</span>
            <div className="flex gap-2">
              {[2, 3, 4, 5].map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => {
                    setDraftCubeSize(size);
                    setDraftRound(null);
                  }}
                  className={`rounded-md border px-4 py-2 text-sm font-medium transition-colors ${
                    draftCubeSize === size
                      ? "border-zinc-900 bg-zinc-900 text-white"
                      : "border-zinc-300 text-zinc-700 hover:bg-zinc-100"
                  }`}
                >
                  {size} x {size} x {size}
                </button>
              ))}
            </div>
            <span className="text-xs text-zinc-400">
              라운드마다 다르게 설정할 수 있습니다 — 바꾼 뒤 문제 생성을 누르면 이 크기로 다시
              생성됩니다.
            </span>
          </div>

          <button
            type="button"
            onClick={handleRefresh}
            disabled={generating}
            className="self-start rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-50"
          >
            {generating ? "생성 중..." : "문제 생성"}
          </button>

          {draftRound && (
            <CubeProjectionPreview
              frontView={draftRound.frontView}
              sideView={draftRound.sideView}
              topView={draftRound.topView}
              correctAnswer={draftRound.correctAnswer}
              showAnswers={answerVisibleToPresenter}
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
            <p className="text-sm text-zinc-500">
              모드: {r.mode === "MAX" ? "최대 개수" : "최소 개수"}, {r.cubeSize}x{r.cubeSize}x
              {r.cubeSize}
            </p>
          </div>
        ))}
      </div>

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
