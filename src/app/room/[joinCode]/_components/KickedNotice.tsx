"use client";

import { SafetyBackdrop } from "@/components/SafetyBackdrop";

// Shared by every participant-facing screen (NORMAL/TEAM/GROUP/SOLO's
// WaitingRoom+GroupWorkspace, and each brain game's ParticipantClient)
// -- a kicked participant's session cookie stays valid (removal is a
// soft DB flag, not a cookie/session revocation), so the SAME tab that
// was already open simply starts receiving this on its next poll tick
// instead of a 404. reason is optional (R: 강퇴 사유 입력은 필수 아님).
export function KickedNotice({ reason }: { reason: string | null }) {
  return (
    <div className="relative flex flex-1 items-center justify-center overflow-hidden bg-zinc-50 px-4">
      <SafetyBackdrop />
      <div className="relative w-full max-w-sm rounded-xl border border-red-200 bg-white p-8 text-center shadow-sm">
        <p className="mb-2 text-lg font-semibold text-red-700">강퇴되었습니다</p>
        {reason ? (
          <p className="mb-1 text-sm text-zinc-700">사유: {reason}</p>
        ) : (
          <p className="mb-1 text-sm text-zinc-500">사유가 전달되지 않았습니다.</p>
        )}
        <p className="text-sm text-zinc-500">
          새 닉네임으로 다시 입장할 수 있습니다.
        </p>
      </div>
    </div>
  );
}
