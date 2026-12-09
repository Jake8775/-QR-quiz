"use client";

import { useState } from "react";

// LOBBY-only (presenter may kick a participant before the game starts,
// not mid-game -- see kick/route.ts's identical restriction). reason is
// optional (R: 강퇴 사유 입력은 필수 아님) -- unlike GroupRejectModal's
// textarea, the confirm button stays enabled with an empty reason.
export function KickParticipantModal({
  nickname,
  showDeleteGroupContentOption,
  submitting,
  onClose,
  onConfirm,
}: {
  nickname: string;
  // True only when this participant is the sole (non-removed) member of
  // their own group -- SOLO's 1-person group, or a GROUP/MATH_GAME team
  // down to its last member. A multi-member group's authored content
  // belongs to the whole group, not just this one member, so the
  // checkbox never applies there.
  showDeleteGroupContentOption: boolean;
  submitting: boolean;
  onClose: () => void;
  onConfirm: (params: { reason: string; deleteGroupContent: boolean }) => void;
}) {
  const [reason, setReason] = useState("");
  const [deleteGroupContent, setDeleteGroupContent] = useState(false);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
      <div className="w-full max-w-sm rounded-xl bg-white p-6 shadow-lg">
        <h2 className="mb-3 text-lg font-semibold text-zinc-900">{nickname}님 강퇴</h2>
        <label className="flex flex-col gap-1">
          <span className="text-sm text-zinc-700">강퇴 사유 (선택)</span>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            placeholder="예: 부적절한 닉네임"
            className="rounded-md border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-500"
          />
        </label>
        <p className="mt-1 text-xs text-zinc-400">
          입력한 사유는 강퇴된 참가자의 화면에 그대로 보입니다.
        </p>

        {showDeleteGroupContentOption && (
          <label className="mt-3 flex items-start gap-2 text-sm text-zinc-700">
            <input
              type="checkbox"
              checked={deleteGroupContent}
              onChange={(e) => setDeleteGroupContent(e.target.checked)}
              className="mt-0.5"
            />
            <span>이 참가자가 작성한 문제도 함께 삭제</span>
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
            onClick={() => onConfirm({ reason: reason.trim(), deleteGroupContent })}
            disabled={submitting}
            className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-red-700 disabled:opacity-50"
          >
            {submitting ? "강퇴 중..." : "강퇴"}
          </button>
        </div>
      </div>
    </div>
  );
}
