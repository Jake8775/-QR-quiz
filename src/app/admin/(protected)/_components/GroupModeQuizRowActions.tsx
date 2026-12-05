"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { MathSubgame, QuizMode } from "@/types/database.types";
import type { RoomSummary } from "../queries";
import { deleteQuizAction } from "../quizzes/actions";
import { reuseBaseballRoomAction } from "../rooms/baseball-actions";
import { reuseCubeRoomAction } from "../rooms/cube-actions";
import { reuseDevilsPlanRoomAction } from "../rooms/devils-plan-actions";
import { reuseMathTowerRoomAction } from "../rooms/math-tower-actions";
import { RoomCreateModal } from "./RoomCreateModal";
import { RoomListForQuiz } from "./RoomListForQuiz";

const REUSE_ACTION: Record<
  MathSubgame,
  (quizId: string, teamMode: boolean, groupCount?: number) => Promise<
    { success: true; roomId: string } | { success: false; error: string }
  >
> = {
  BASEBALL: reuseBaseballRoomAction,
  CUBE_SPATIAL: reuseCubeRoomAction,
  DEVILS_PLAN: reuseDevilsPlanRoomAction,
  MATH_TOWER: reuseMathTowerRoomAction,
};

// Shared row actions for GROUP/SOLO/MATH_GAME. GROUP/SOLO still create
// their room+content together at room-creation time (members author
// questions after joining) -- no reuse concept, so still only "삭제"
// makes sense there. MATH_GAME is different now: its round content is
// durably saved as quiz_id-keyed templates at first creation (see
// create{Game}RoomAction), so an existing brain-game quiz CAN be reused
// to create another room -- "방 만들기" is shown for it here, same as
// NORMAL/TEAM's QuizListActions, opening RoomCreateModal to pick
// 개인전/팀전 fresh and then calling that sub-game's own
// reuse{Game}RoomAction (R: 두뇌게임도 방 만들기 버튼으로 재사용 가능해야
// 한다). TEAM mode itself no longer uses this component -- it authors
// questions through the same QuizEditor/saveQuizAction pipeline as
// NORMAL, so it reuses QuizListActions instead (see page.tsx). 삭제
// reuses the existing deleteQuizAction, which now force-deletes this
// quiz's rooms (and their game history) along with the quiz itself.
export function GroupModeQuizRowActions({
  quizId,
  mode,
  mathSubgame,
  rooms,
}: {
  quizId: string;
  mode: QuizMode;
  mathSubgame: MathSubgame | null;
  rooms: RoomSummary[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);

  const canCreateRoom = mode === "MATH_GAME" && mathSubgame !== null;

  async function handleDelete() {
    if (busy) return;
    const hasRoomActivity = rooms.some((r) => r.hasActivity);
    const warning = hasRoomActivity
      ? "⚠️ 이 퀴즈의 방에는 게임 기록(참가자/점수)이 있습니다. 삭제하면 기록이 복구 불가능하게 사라집니다.\n\n"
      : "";
    if (!confirm(`${warning}이 퀴즈를 삭제하시겠습니까?`)) return;
    setBusy(true);
    setError(null);
    const result = await deleteQuizAction(quizId);
    setBusy(false);
    if (!result.success) {
      setError(result.error);
      return;
    }
    router.refresh();
  }

  async function handleCreateRoom(input: { teamMode: boolean; groupCount?: number }) {
    if (busy || !mathSubgame) return;
    setBusy(true);
    setError(null);
    const result = await REUSE_ACTION[mathSubgame](quizId, input.teamMode, input.groupCount);
    setBusy(false);
    if (!result.success) {
      setError(result.error);
      return;
    }
    setShowCreateModal(false);
    router.push(`/admin/rooms/${result.roomId}`);
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        {canCreateRoom && (
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            disabled={busy}
            className="text-zinc-600 underline transition-colors hover:text-zinc-900 disabled:opacity-50"
          >
            방 만들기
          </button>
        )}
        <button
          type="button"
          onClick={handleDelete}
          disabled={busy}
          className="text-red-600 underline transition-colors hover:text-red-700 disabled:opacity-50"
        >
          삭제
        </button>
        {/* GROUP/SOLO has no 수정/복제/방 만들기 (content is authored by
            participants after joining, not by the presenter beforehand),
            but NORMAL/TEAM's QuizListActions has all 4 on this row -- this
            invisible spacer keeps both action rows (and so both cards)
            the same height instead of GROUP/SOLO cards looking shorter. */}
        {!canCreateRoom && (
          <span aria-hidden className="invisible">
            수정 복제 방 만들기
          </span>
        )}
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
      <RoomListForQuiz rooms={rooms} mathSubgame={mathSubgame} />
      {showCreateModal && (
        <RoomCreateModal
          submitting={busy}
          onClose={() => setShowCreateModal(false)}
          onConfirm={handleCreateRoom}
        />
      )}
    </div>
  );
}
