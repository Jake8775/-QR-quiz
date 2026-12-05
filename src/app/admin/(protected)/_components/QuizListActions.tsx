"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { RoomSummary } from "../queries";
import { deleteQuizAction, duplicateQuizAction } from "../quizzes/actions";
import { createPresenterRoomAction } from "../rooms/actions";
import { RoomCreateModal } from "./RoomCreateModal";
import { RoomListForQuiz } from "./RoomListForQuiz";

// NORMAL/TEAM content is authored through the same QuizEditor/
// saveQuizAction pipeline either way (mode only ever changed the
// heading text), so "방 만들기" now always opens RoomCreateModal and
// lets the presenter pick 개인전/팀전 fresh for THIS room -- the quiz's
// own `mode` (still present on the row) no longer gates or is read by
// this flow at all (R: 같은 콘텐츠로 방을 만들 때마다 개인전/팀전을 다시
// 선택할 수 있게).
export function QuizListActions({
  quizId,
  rooms = [],
  questionCount,
}: {
  quizId: string;
  // This quiz's rooms (there can be more than one -- NORMAL/TEAM quizzes
  // are reusable across rooms). deleteQuizAction force-deletes all of
  // them along with the quiz, so the confirm prompt warns if any carry
  // game history, and RoomListForQuiz lets the presenter inspect/delete
  // them individually without touching the quiz itself.
  rooms?: RoomSummary[];
  // Shown on the same row as "방 목록 보기", right-aligned.
  questionCount: number;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);

  async function handleDuplicate() {
    if (busy) return;
    setBusy(true);
    await duplicateQuizAction(quizId);
    setBusy(false);
    router.refresh();
  }

  async function handleDelete() {
    if (busy) return;
    const hasRoomActivity = rooms.some((r) => r.hasActivity);
    const warning = hasRoomActivity
      ? "⚠️ 이 퀴즈의 방에는 게임 기록(참가자/점수)이 있습니다. 삭제하면 기록이 복구 불가능하게 사라집니다.\n\n"
      : "";
    if (!confirm(`${warning}이 퀴즈를 삭제하시겠습니까?`)) return;
    setBusy(true);
    await deleteQuizAction(quizId);
    setBusy(false);
    router.refresh();
  }

  async function handleCreateRoom(input: { teamMode: boolean; groupCount?: number }) {
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = await createPresenterRoomAction(quizId, input.teamMode, input.groupCount);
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
      <div className="flex flex-wrap gap-3 text-sm">
        <Link
          href={`/admin/quizzes/${quizId}/edit`}
          className="text-zinc-600 underline transition-colors hover:text-zinc-900"
        >
          수정
        </Link>
        <button
          type="button"
          onClick={handleDuplicate}
          disabled={busy}
          className="text-zinc-600 underline transition-colors hover:text-zinc-900 disabled:opacity-50"
        >
          복제
        </button>
        <button
          type="button"
          onClick={() => setShowCreateModal(true)}
          disabled={busy}
          className="text-zinc-600 underline transition-colors hover:text-zinc-900 disabled:opacity-50"
        >
          방 만들기
        </button>
        <button
          type="button"
          onClick={handleDelete}
          disabled={busy}
          className="text-red-600 underline transition-colors hover:text-red-700 disabled:opacity-50"
        >
          삭제
        </button>
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
      <div className="flex items-center justify-between gap-2">
        <RoomListForQuiz rooms={rooms} />
        <span className="shrink-0 text-xs text-zinc-500">문제 {questionCount}개</span>
      </div>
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
