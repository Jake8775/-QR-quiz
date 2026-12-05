"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  baseballSetupSchema,
  isValidBaseballNumber,
  type BaseballRoundAnswerInput,
  type BaseballSetupInput,
} from "@/lib/validation/baseball";
import { createBaseballRoomAction } from "../../baseball-actions";

// Round count is derived from roundAnswers.length (not a separate
// input) -- resizing the answers array IS resizing the round count, so
// there's only one source of truth instead of two fields that could
// disagree. Each round is independently either "manual" (presenter
// types the digits, kept in `answer`) or "random" (server rolls it at
// room-creation time -- `answer` here is just the client-side draft
// text for the manual input, discarded/never sent when mode is
// "random", so a random round's digits never exist on the client at
// all, let alone in a request body the presenter could inspect).
type RoundDraft = { mode: "manual" | "random"; answer: string };

export function BaseballRoomSetupForm() {
  const router = useRouter();
  const [topic, setTopic] = useState("");
  const [digitCount, setDigitCount] = useState(3);
  const [timeLimitSeconds, setTimeLimitSeconds] = useState(30);
  const [roundAnswers, setRoundAnswers] = useState<RoundDraft[]>([
    { mode: "manual", answer: "" },
  ]);
  const [teamMode, setTeamMode] = useState(false);
  const [groupCount, setGroupCount] = useState(4);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function setRoundCount(count: number) {
    const clamped = Math.max(1, Math.min(10, count));
    setRoundAnswers((prev) => {
      const next = [...prev];
      if (clamped > next.length) {
        while (next.length < clamped) next.push({ mode: "manual", answer: "" });
      } else {
        next.length = clamped;
      }
      return next;
    });
  }

  function updateAnswer(index: number, value: string) {
    const digitsOnly = value.replace(/\D/g, "").slice(0, digitCount);
    setRoundAnswers((prev) =>
      prev.map((r, i) => (i === index ? { ...r, answer: digitsOnly } : r)),
    );
  }

  function setRoundMode(index: number, mode: "manual" | "random") {
    setRoundAnswers((prev) => prev.map((r, i) => (i === index ? { ...r, mode } : r)));
  }

  function answerError(round: RoundDraft): string | null {
    if (round.mode === "random") return null;
    if (!round.answer) return null;
    if (round.answer.length !== digitCount) return `${digitCount}자리를 입력하세요`;
    if (!isValidBaseballNumber(round.answer, digitCount)) return "중복된 숫자가 있습니다";
    return null;
  }

  async function handleSubmit() {
    if (saving) return;
    setError(null);

    const input: BaseballSetupInput = {
      topic,
      digitCount,
      timeLimitSeconds,
      roundAnswers: roundAnswers.map<BaseballRoundAnswerInput>((r) =>
        r.mode === "random" ? { mode: "random" } : { mode: "manual", answer: r.answer },
      ),
      teamMode,
      groupCount: teamMode ? groupCount : undefined,
    };
    const clientCheck = baseballSetupSchema.safeParse(input);
    if (!clientCheck.success) {
      setError(clientCheck.error.issues[0]?.message ?? "입력값을 확인해주세요");
      return;
    }

    setSaving(true);
    const result = await createBaseballRoomAction(input);
    setSaving(false);

    if (!result.success) {
      setError(result.error);
      return;
    }
    router.push(`/admin/rooms/${result.roomId}`);
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <h1 className="mb-6 text-lg font-semibold text-zinc-900">
        야구게임 방 만들기
      </h1>

      <div className="flex flex-col gap-4">
        <label className="flex flex-col gap-1">
          <span className="text-sm text-zinc-700">게임 주제</span>
          <input
            type="text"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="예: 숫자야구"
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
              팀전에서는 팀별로 한 명씩 돌아가며 정답을 시도합니다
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

        <label className="flex flex-col gap-1">
          <span className="text-sm text-zinc-700">자리수</span>
          <input
            type="number"
            min={2}
            max={5}
            value={digitCount}
            onChange={(e) => setDigitCount(Number(e.target.value))}
            className="w-24 rounded-md border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-500"
          />
          <span className="text-xs text-zinc-400">
            2~5자리, 모든 라운드에 공통으로 적용됩니다
          </span>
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
          <span className="text-sm text-zinc-700">라운드 수</span>
          <input
            type="number"
            min={1}
            max={10}
            value={roundAnswers.length}
            onChange={(e) => setRoundCount(Number(e.target.value))}
            className="w-24 rounded-md border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-500"
          />
        </label>

        <div className="flex flex-col gap-2">
          <span className="text-sm text-zinc-700">라운드별 정답</span>
          <span className="text-xs text-zinc-400">
            &quot;랜덤&quot;으로 두면 방 생성 시 서버가 무작위로 정답을 정하고, 진행자인
            나도 그 숫자를 볼 수 없습니다.
          </span>
          {roundAnswers.map((round, i) => {
            const err = answerError(round);
            return (
              <div key={i} className="flex items-center gap-2">
                <span className="w-16 shrink-0 text-sm text-zinc-500">
                  라운드 {i + 1}
                </span>
                <div className="flex items-center gap-1 rounded-md border border-zinc-300 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setRoundMode(i, "manual")}
                    className={`rounded-sm px-2 py-1 transition-colors ${
                      round.mode === "manual"
                        ? "bg-zinc-900 text-white"
                        : "text-zinc-600 hover:bg-zinc-100"
                    }`}
                  >
                    직접 입력
                  </button>
                  <button
                    type="button"
                    onClick={() => setRoundMode(i, "random")}
                    className={`rounded-sm px-2 py-1 transition-colors ${
                      round.mode === "random"
                        ? "bg-zinc-900 text-white"
                        : "text-zinc-600 hover:bg-zinc-100"
                    }`}
                  >
                    랜덤
                  </button>
                </div>
                {round.mode === "manual" ? (
                  <input
                    type="text"
                    inputMode="numeric"
                    value={round.answer}
                    onChange={(e) => updateAnswer(i, e.target.value)}
                    placeholder={`${digitCount}자리 숫자`}
                    className="w-32 rounded-md border border-zinc-300 px-3 py-2 text-center text-sm tracking-widest outline-none focus:border-zinc-500"
                  />
                ) : (
                  <span className="w-32 rounded-md border border-dashed border-zinc-300 px-3 py-2 text-center text-sm text-zinc-400">
                    방 생성 시 결정
                  </span>
                )}
                {err && <span className="text-xs text-red-600">{err}</span>}
              </div>
            );
          })}
        </div>
      </div>

      {error && (
        <p className="mt-4 rounded-md bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={handleSubmit}
        disabled={saving}
        className="mt-6 rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-50"
      >
        {saving ? "생성 중..." : "방 생성"}
      </button>
    </div>
  );
}
