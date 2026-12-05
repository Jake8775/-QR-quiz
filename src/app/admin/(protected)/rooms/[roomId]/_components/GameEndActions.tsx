"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { deleteQuizAction } from "../../../quizzes/actions";

// Shown on every "게임이 종료되었습니다" screen (baseball/cube/devils-plan/
// the shared LobbyClient for SOLO/GROUP) -- each of those modes creates a
// brand-new quiz+room per play (R6/8-2 confirmed with the user: unlike
// NORMAL/TEAM's one-quiz-many-rooms reuse, these never get reused), so
// every finished game silently accumulates a permanent quiz+room the
// presenter can only clean up later from the room list one at a time (R:
// 게임하고 나면 기록이 항상 자동 보존되는데... 방이 너무 산만하고 많아).
// This lets the presenter decide right here, right after seeing the
// results, instead of always keeping it by default.
export function GameEndActions({ quizId }: { quizId: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDeleteAndExit() {
    setDeleting(true);
    setError(null);
    const result = await deleteQuizAction(quizId);
    if (!result.success) {
      setError(result.error);
      setDeleting(false);
      setConfirming(false);
      return;
    }
    router.push("/admin");
  }

  if (confirming) {
    return (
      <div className="mt-8 flex flex-col items-center gap-3 rounded-md border border-red-300 bg-red-50 px-6 py-4">
        <p className="text-sm text-red-800">
          이 방의 기록(참가자/점수)이 영구히 삭제됩니다. 되돌릴 수 없습니다. 계속할까요?
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setConfirming(false)}
            disabled={deleting}
            className="rounded-md border border-zinc-300 px-4 py-2 text-sm text-zinc-700 hover:bg-zinc-100 disabled:opacity-50"
          >
            취소
          </button>
          <button
            type="button"
            onClick={handleDeleteAndExit}
            disabled={deleting}
            className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
          >
            {deleting ? "삭제 중..." : "삭제하고 나가기"}
          </button>
        </div>
        {error && <p className="text-sm text-red-700">{error}</p>}
      </div>
    );
  }

  return (
    <div className="mt-8 flex flex-col items-center gap-2">
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => router.push("/admin")}
          className="rounded-md bg-zinc-900 px-6 py-3 text-sm font-medium text-white transition-colors hover:bg-zinc-800"
        >
          기록 보존하고 나가기
        </button>
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="rounded-md border border-zinc-300 px-6 py-3 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-100"
        >
          기록 삭제하고 나가기
        </button>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
