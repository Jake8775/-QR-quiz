"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { soloModeSetupSchema, type SoloModeSetupInput } from "@/lib/validation/solo";
import { groupModeSetupSchema, type GroupModeSetupInput } from "@/lib/validation/groupMode";
import { createSoloModeRoomAction } from "../../solo-actions";
import { createGroupModeRoomAction } from "../../group-actions";
import { TeamModeToggle } from "../../_components/TeamModeToggle";
import { GroupCountField } from "../../_components/GroupCountField";

// A single form for both 개인전(SOLO) and 팀전(GROUP) instead of
// swapping between SoloRoomSetupForm/GroupRoomSetupForm -- every field
// both modes share stays visible and keeps its value across the toggle
// (nothing is unmounted), and 조 개수 (SOLO-irrelevant) is disabled
// with a note instead of disappearing (R: 모든 입력항목을 다 표시해놓고
// 팀전 누를경우 개인전에서만 입력 가능한 항목은 비활성화시키고... 라고
// 안내해주면 되잖아). createSoloModeRoomAction/createGroupModeRoomAction
// and their zod schemas stay completely untouched -- this form just
// picks which one to call at submit time.
export function ParticipantAuthoredSetupForm() {
  const router = useRouter();
  const [teamMode, setTeamMode] = useState(false);
  const [topic, setTopic] = useState("");
  const [groupCount, setGroupCount] = useState(4);
  const [questionCount, setQuestionCount] = useState(3);
  const [timeLimitSeconds, setTimeLimitSeconds] = useState(30);
  const [optionsCount, setOptionsCount] = useState(4);
  const [maxPoints, setMaxPoints] = useState(1000);
  const [minPoints, setMinPoints] = useState(300);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit() {
    if (saving) return;
    setError(null);

    if (teamMode) {
      const input: GroupModeSetupInput = {
        topic,
        groupCount,
        questionsPerGroup: questionCount,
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
      return;
    }

    const input: SoloModeSetupInput = {
      topic,
      questionsPerPerson: questionCount,
      timeLimitSeconds,
      optionsCount,
      maxPoints,
      minPoints,
    };
    const clientCheck = soloModeSetupSchema.safeParse(input);
    if (!clientCheck.success) {
      setError(clientCheck.error.issues[0]?.message ?? "입력값을 확인해주세요");
      return;
    }
    setSaving(true);
    const result = await createSoloModeRoomAction(input);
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
        참가자 출제전 방 만들기
      </h1>

      <div className="flex flex-col gap-4">
        <label className="flex flex-col gap-1">
          <span className="text-sm text-zinc-700">문제 주제</span>
          <input
            type="text"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder={teamMode ? "예: 우리 팀 소개" : "예: 자기소개"}
            className="rounded-md border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-500"
          />
        </label>

        <TeamModeToggle
          value={teamMode}
          onChange={setTeamMode}
          teamNote="팀전에서는 조원이 함께 문제를 출제하고, 개인전에서는 각자 자기 문제만 출제합니다"
        />

        <GroupCountField teamMode={teamMode} value={groupCount} onChange={setGroupCount} />

        <label className="flex flex-col gap-1">
          <span className="text-sm text-zinc-700">{teamMode ? "조별 문제 수" : "개인별 문제 수"}</span>
          <input
            type="number"
            min={1}
            max={50}
            value={questionCount}
            onChange={(e) => setQuestionCount(Number(e.target.value))}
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
