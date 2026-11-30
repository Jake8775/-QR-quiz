"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  baseballSetupSchema,
  isValidBaseballNumber,
  type BaseballSetupInput,
} from "@/lib/validation/baseball";
import { createBaseballRoomAction } from "../../baseball-actions";

// Round count is derived from roundAnswers.length (not a separate
// input) -- resizing the answers array IS resizing the round count, so
// there's only one source of truth instead of two fields that could
// disagree.
export function BaseballRoomSetupForm() {
  const router = useRouter();
  const [topic, setTopic] = useState("");
  const [digitCount, setDigitCount] = useState(4);
  const [timeLimitSeconds, setTimeLimitSeconds] = useState(10);
  const [roundAnswers, setRoundAnswers] = useState<string[]>(["", "", ""]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function setRoundCount(count: number) {
    const clamped = Math.max(1, Math.min(10, count));
    setRoundAnswers((prev) => {
      const next = [...prev];
      if (clamped > next.length) {
        while (next.length < clamped) next.push("");
      } else {
        next.length = clamped;
      }
      return next;
    });
  }

  function updateAnswer(index: number, value: string) {
    const digitsOnly = value.replace(/\D/g, "").slice(0, digitCount);
    setRoundAnswers((prev) => prev.map((a, i) => (i === index ? digitsOnly : a)));
  }

  function answerError(answer: string): string | null {
    if (!answer) return null;
    if (answer.length !== digitCount) return `${digitCount}자리를 입력하세요`;
    if (!isValidBaseballNumber(answer, digitCount)) return "중복된 숫자가 있습니다";
    return null;
  }

  async function handleSubmit() {
    if (saving) return;
    setError(null);

    const input: BaseballSetupInput = {
      topic,
      digitCount,
      timeLimitSeconds,
      roundAnswers,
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
          {roundAnswers.map((answer, i) => {
            const err = answerError(answer);
            return (
              <div key={i} className="flex items-center gap-2">
                <span className="w-16 shrink-0 text-sm text-zinc-500">
                  라운드 {i + 1}
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={answer}
                  onChange={(e) => updateAnswer(i, e.target.value)}
                  placeholder={`${digitCount}자리 숫자`}
                  className="w-32 rounded-md border border-zinc-300 px-3 py-2 text-center text-sm tracking-widest outline-none focus:border-zinc-500"
                />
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
