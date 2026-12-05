"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  groupModeSetupSchema,
  type GroupModeSetupInput,
} from "@/lib/validation/groupMode";
import { createGroupModeRoomAction } from "../../group-actions";
import type { SharedParticipantAuthoredFields } from "../../new-solo/_components/SoloRoomSetupForm";

export function GroupRoomSetupForm({
  initialSharedFields,
  onSharedFieldsChange,
}: {
  initialSharedFields?: SharedParticipantAuthoredFields;
  onSharedFieldsChange?: (fields: SharedParticipantAuthoredFields) => void;
} = {}) {
  const router = useRouter();
  const [topic, setTopic] = useState(initialSharedFields?.topic ?? "");
  const [groupCount, setGroupCount] = useState(4);
  const [questionsPerGroup, setQuestionsPerGroup] = useState(
    initialSharedFields?.questionCount ?? 3,
  );
  const [timeLimitSeconds, setTimeLimitSeconds] = useState(
    initialSharedFields?.timeLimitSeconds ?? 30,
  );
  const [optionsCount, setOptionsCount] = useState(initialSharedFields?.optionsCount ?? 4);
  const [maxPoints, setMaxPoints] = useState(initialSharedFields?.maxPoints ?? 1000);
  const [minPoints, setMinPoints] = useState(initialSharedFields?.minPoints ?? 300);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    onSharedFieldsChange?.({
      topic,
      questionCount: questionsPerGroup,
      timeLimitSeconds,
      optionsCount,
      maxPoints,
      minPoints,
    });
    // onSharedFieldsChange intentionally excluded -- see
    // SoloRoomSetupForm's identical effect for why.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topic, questionsPerGroup, timeLimitSeconds, optionsCount, maxPoints, minPoints]);

  async function handleSubmit() {
    if (saving) return;
    setError(null);

    const input: GroupModeSetupInput = {
      topic,
      groupCount,
      questionsPerGroup,
      timeLimitSeconds,
      optionsCount,
      maxPoints,
      minPoints,
    };
    const clientCheck = groupModeSetupSchema.safeParse(input);
    if (!clientCheck.success) {
      setError(clientCheck.error.issues[0]?.message ?? "입력값을 확인해주세요");
      return;
    }

    setSaving(true);
    const result = await createGroupModeRoomAction(input);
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
        조별모드 방 만들기
      </h1>

      <div className="flex flex-col gap-4">
        <label className="flex flex-col gap-1">
          <span className="text-sm text-zinc-700">문제 주제</span>
          <input
            type="text"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="예: 우리 팀 소개"
            className="rounded-md border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-500"
          />
        </label>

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

        <label className="flex flex-col gap-1">
          <span className="text-sm text-zinc-700">조별 문제 수</span>
          <input
            type="number"
            min={1}
            max={50}
            value={questionsPerGroup}
            onChange={(e) => setQuestionsPerGroup(Number(e.target.value))}
            className="w-24 rounded-md border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-500"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-sm text-zinc-700">문제당 제한 시간(초)</span>
          <input
            type="number"
            min={5}
            max={300}
            value={timeLimitSeconds}
            onChange={(e) => setTimeLimitSeconds(Number(e.target.value))}
            className="w-24 rounded-md border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-500"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-sm text-zinc-700">보기 개수 (몇지선다)</span>
          <input
            type="number"
            min={2}
            max={6}
            value={optionsCount}
            onChange={(e) => setOptionsCount(Number(e.target.value))}
            className="w-24 rounded-md border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-500"
          />
          <span className="text-xs text-zinc-400">
            모든 참가자가 이 개수로 통일해서 문제를 작성합니다
          </span>
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-sm text-zinc-700">최고점</span>
          <input
            type="number"
            min={0}
            max={10000}
            value={maxPoints}
            onChange={(e) => setMaxPoints(Number(e.target.value))}
            className="w-24 rounded-md border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-500"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-sm text-zinc-700">최저점</span>
          <input
            type="number"
            min={0}
            max={10000}
            value={minPoints}
            onChange={(e) => setMinPoints(Number(e.target.value))}
            className="w-24 rounded-md border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-500"
          />
        </label>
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
