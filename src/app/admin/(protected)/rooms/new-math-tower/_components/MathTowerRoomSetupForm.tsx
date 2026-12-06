"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { GeneratedRound } from "@/lib/mathTowerGame/generateRound";
import { mathTowerSetupSchema, type MathTowerSetupInput } from "@/lib/validation/mathTowerGame";
import {
  generateMathTowerRoundAction,
  createMathTowerRoomAction,
} from "../../math-tower-actions";
import { TeamModeToggle } from "../../_components/TeamModeToggle";
import { GroupCountField } from "../../_components/GroupCountField";
import { MathTowerBlockPreview } from "./MathTowerBlockPreview";

type Step = "SETTINGS" | "ROUNDS" | "REVIEW";

// Same 3-step wizard shape as DevilsPlanRoomSetupForm (설정 입력 ->
// 새로고침/확정 반복 -> 최종 확인). Unlike devils-plan, one extra control
// (layerCount, 목표층수) lives in the ROUNDS step itself rather than
// SETTINGS -- the presenter can change it before generating each round,
// so different rounds in the same room can have different layer
// counts (R: 라운드마다 목표층수를 진행자가 바꿔서 문제 생성할 수 있게).
// This only changes the wizard UI -- generateValidRound already takes
// layerCount per call and math_tower_rounds already stores layer_count
// per round_index, so no schema/server change was needed.
export function MathTowerRoomSetupForm() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("SETTINGS");

  const [topic, setTopic] = useState("");
  const [layerCount, setLayerCount] = useState(3);
  const [roundCount, setRoundCount] = useState(1);
  const [timeLimitSeconds, setTimeLimitSeconds] = useState(60);
  // Base values the user confirmed: higher than devils-plan's 100/50
  // default -- speed-scaled scoring (0.5초 즉답 100% ~ 마감직전 50%) reads
  // more naturally at this larger scale.
  const [correctPoints, setCorrectPoints] = useState(1000);
  const [wrongPoints, setWrongPoints] = useState(300);
  const [teamMode, setTeamMode] = useState(false);
  const [groupCount, setGroupCount] = useState(4);
  // Controls only the "새로고침" preview below (showAnswers on
  // MathTowerBlockPreview) -- purely client-side, never sent to
  // createMathTowerRoomAction. Same checkbox/label as devils-plan's
  // setup form (R: 수식완성처럼 수식의탑도 새로고침 미리보기에서 정답을
  // 숨길 수 있게) -- math-tower never had an answer_visible_to_presenter
  // DB column at all (see docs/brain-game-rules.md 섹션 7), so there is
  // nothing to persist here either.
  const [answerVisibleToPresenter, setAnswerVisibleToPresenter] = useState(true);

  const [confirmedRounds, setConfirmedRounds] = useState<GeneratedRound[]>([]);
  const [draftRound, setDraftRound] = useState<GeneratedRound | null>(null);
  const [generating, setGenerating] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const curRoundIndex = confirmedRounds.length;
  const allRoundsConfirmed = confirmedRounds.length >= roundCount;

  async function handleRefresh() {
    setGenerating(true);
    setError(null);
    try {
      const result = await generateMathTowerRoundAction(layerCount);
      if (!result.success) {
        setError(result.error);
        return;
      }
      setDraftRound(result.round);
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

    const input: MathTowerSetupInput = {
      topic,
      roundCount,
      timeLimitSeconds,
      correctPoints,
      wrongPoints,
      teamMode,
      groupCount: teamMode ? groupCount : undefined,
      rounds: confirmedRounds,
    };
    const clientCheck = mathTowerSetupSchema.safeParse(input);
    if (!clientCheck.success) {
      setError(clientCheck.error.issues[0]?.message ?? "입력값을 확인해주세요");
      return;
    }

    setSaving(true);
    const result = await createMathTowerRoomAction(input);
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
        <h1 className="mb-6 text-lg font-semibold text-zinc-900">수식의탑 방 만들기 — 설정</h1>

        <div className="flex flex-col gap-4">
          <label className="flex flex-col gap-1">
            <span className="text-sm text-zinc-700">게임 주제</span>
            <input
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="예: 수식의탑"
              className="rounded-md border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-500"
            />
          </label>

          <TeamModeToggle
            value={teamMode}
            onChange={setTeamMode}
            teamNote="팀전에서는 팀원 중 누구든 맞히면 팀 전체가 맞힌 것으로 인정되고, 개인 점수 없이 팀 점수만 집계됩니다"
          />

          <GroupCountField
            teamMode={teamMode}
            value={groupCount}
            onChange={setGroupCount}
            teamNote="팀전에서는 개인 순위가 아니라 팀별 점수(평균이 아닌 직접 합산)만 보여줍니다"
          />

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
            <span className="text-sm text-zinc-700">라운드 제한 시간(초)</span>
            <input
              type="number"
              min={5}
              max={120}
              value={timeLimitSeconds}
              onChange={(e) => setTimeLimitSeconds(Number(e.target.value))}
              className="w-24 rounded-md border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-500"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-sm text-zinc-700">정답 가점 (즉답 시 100%)</span>
            <input
              type="number"
              min={1}
              max={10000}
              value={correctPoints}
              onChange={(e) => setCorrectPoints(Number(e.target.value))}
              className="w-24 rounded-md border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-500"
            />
            <span className="text-xs text-zinc-400">
              제한시간 시작 즉시 맞히면 100%, 마감 직전 맞히면 50%까지 선형으로 감소합니다
            </span>
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-sm text-zinc-700">오답 감점</span>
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
                ? "새로고침으로 문제를 만들 때 정답 후보가 바로 보입니다"
                : "새로고침으로 문제를 만들 때 정답 후보가 숨겨집니다 (라운드 확정 여부와는 무관합니다)"}
            </span>
          </div>

          <p className="rounded-md bg-zinc-50 px-3 py-2 text-xs text-zinc-500">
            수식의탑은 정답 조합이 소진되지 않아 같은 정답을 여러 명/팀이 각자 맞힐 수 있는
            게임입니다 — 다른 사람이 베껴 쓰는 걸 막기 위해, 진행자 화면과 참가자 화면
            모두에서 라운드가 끝나기 전에는 누구의 제출 수식도 보이지 않고, 라운드가 끝나야
            전체 정답 조합이 모두에게 공개됩니다(정답 후보 개수는 항상 공개됩니다).
          </p>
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
          새로고침을 눌러 문제를 생성하고, 괜찮으면 확정해주세요. 몇 번이든 다시 생성할 수 있습니다.
        </p>

        {confirmedRounds.length > 0 && (
          <div className="mb-6 flex flex-col gap-1">
            {confirmedRounds.map((r, i) => (
              <div
                key={i}
                className="flex items-center justify-between gap-2 text-sm text-zinc-500"
              >
                <span>
                  라운드 {i + 1} 확정됨 — 목표 {r.targetNumber} ({r.layerCount}층), 정답{" "}
                  {r.answerCombinations.length}개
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
          <label className="flex flex-col gap-1">
            <span className="text-sm text-zinc-700">이 라운드의 목표층수</span>
            <input
              type="number"
              min={2}
              max={5}
              value={layerCount}
              onChange={(e) => {
                setLayerCount(Math.max(2, Math.min(5, Number(e.target.value))));
                // Clear the stale preview so it can't be mistaken for one
                // generated at the newly-typed layer count -- it only
                // gets regenerated once "새로고침" is clicked again.
                setDraftRound(null);
              }}
              className="w-24 rounded-md border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-500"
            />
            <span className="text-xs text-zinc-400">
              2~5층까지 선택할 수 있습니다. 라운드마다 다르게 설정할 수 있습니다 — 바꾼 뒤
              새로고침을 누르면 이 층수로 다시 생성됩니다.
            </span>
          </label>

          <button
            type="button"
            onClick={handleRefresh}
            disabled={generating}
            className="self-start rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-50"
          >
            {generating ? "생성 중..." : "새로고침"}
          </button>

          {draftRound && (
            <MathTowerBlockPreview round={draftRound} showAnswers={answerVisibleToPresenter} />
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
              목표 {r.targetNumber} ({r.layerCount}층), 정답 {r.answerCombinations.length}개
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
