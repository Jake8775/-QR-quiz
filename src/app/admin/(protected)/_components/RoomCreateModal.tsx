"use client";

import { useState } from "react";

// Replaces TeamGroupCountModal -- team-ness is no longer baked into the
// quiz's content (quizzes.mode / math_game_team_mode), it's chosen
// fresh every time a room is created from existing content (R: 방을
// 생성할 때마다 개인전/팀전을 다시 선택할 수 있게). Shown for EVERY "방
// 만들기" click now (not just quizzes that were originally created as
// TEAM/team-mode), across presenter-authored (NORMAL/TEAM) and all 4
// brain-game sub-types -- the caller passes only quizId and which
// create-action to call; this modal never needs to know the quiz's
// mode.
export function RoomCreateModal({
  onConfirm,
  onClose,
  submitting,
}: {
  onConfirm: (input: { teamMode: boolean; groupCount?: number }) => void;
  onClose: () => void;
  submitting: boolean;
}) {
  const [teamMode, setTeamMode] = useState(false);
  const [groupCount, setGroupCount] = useState(4);

  function handleConfirm() {
    onConfirm(teamMode ? { teamMode: true, groupCount } : { teamMode: false });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
      <div className="w-full max-w-sm rounded-xl bg-white p-6 shadow-lg">
        <h2 className="mb-3 text-lg font-semibold text-zinc-900">방 만들기</h2>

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
        </div>

        {teamMode && (
          <label className="mt-4 flex flex-col gap-1">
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

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-md border border-zinc-300 px-4 py-2 text-sm text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-50"
          >
            취소
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={submitting}
            className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-50"
          >
            {submitting ? "생성 중..." : "방 생성"}
          </button>
        </div>
      </div>
    </div>
  );
}
