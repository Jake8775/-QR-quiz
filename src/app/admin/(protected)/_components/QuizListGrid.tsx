"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { QuizMode } from "@/types/database.types";
import type { QuizListItem } from "../queries";
import { deleteQuizzesAction } from "../quizzes/actions";
import { QuizListActions } from "./QuizListActions";
import { GroupModeQuizRowActions } from "./GroupModeQuizRowActions";

const MODE_SECTIONS: { mode: QuizMode; title: string }[] = [
  { mode: "NORMAL", title: "개인전" },
  { mode: "TEAM", title: "팀전" },
  { mode: "SOLO", title: "개인별 출제전" },
  { mode: "GROUP", title: "조별 출제전" },
  { mode: "MATH_GAME", title: "수학게임" },
];

const BADGE_CLASS: Record<QuizMode, string> = {
  NORMAL: "bg-zinc-100 text-zinc-600",
  TEAM: "bg-purple-100 text-purple-700",
  SOLO: "bg-amber-100 text-amber-700",
  GROUP: "bg-blue-100 text-blue-700",
  MATH_GAME: "bg-green-100 text-green-700",
};

// Per-card badge text -- SOLO/GROUP's labels wrap onto a second line at
// a fixed point ("개인별"/"출제전") instead of wherever the badge's width
// happens to force a break, so every badge in a column looks the same
// shape regardless of the card's width.
const BADGE_LABEL: Record<QuizMode, string> = {
  NORMAL: "개인전",
  TEAM: "팀전",
  SOLO: "개인별\n출제전",
  GROUP: "조별\n출제전",
  MATH_GAME: "수학\n게임",
};

// A single unified list (no per-mode sections, no fixed columns) so any
// mode's quizzes can land in either grid column. One shared
// checkbox-selection + "선택 삭제" button covers every mode at once --
// deletion is a forced delete (see deleteQuizzesAction): any rooms the
// selected quizzes have, and all their game history, are destroyed along
// with the quiz, so a warning is added to the confirm prompt whenever the
// selection includes a quiz with room activity.
export function QuizListGrid({ quizzes }: { quizzes: QuizListItem[] }) {
  const router = useRouter();
  const [selectedModes, setSelectedModes] = useState<Set<QuizMode>>(new Set());
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const visibleQuizzes =
    selectedModes.size === 0
      ? quizzes
      : quizzes.filter((q) => selectedModes.has(q.mode));

  function toggleModeFilter(mode: QuizMode) {
    setSelectedModes((prev) => {
      const next = new Set(prev);
      if (next.has(mode)) next.delete(mode);
      else next.add(mode);
      return next;
    });
    // Switching the filter can hide already-selected quizzes -- clearing
    // the selection here avoids a hidden card getting force-deleted by
    // "선택 삭제" without the presenter seeing it in the list anymore.
    setSelected(new Set());
  }

  function toggle(quizId: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(quizId)) next.delete(quizId);
      else next.add(quizId);
      return next;
    });
  }

  function toggleAll() {
    setSelected((prev) =>
      prev.size === visibleQuizzes.length
        ? new Set()
        : new Set(visibleQuizzes.map((q) => q.id)),
    );
  }

  async function handleDeleteSelected() {
    if (busy || selected.size === 0) return;
    const ids = [...selected];
    const activeCount = quizzes.filter(
      (q) => ids.includes(q.id) && q.rooms.some((r) => r.hasActivity),
    ).length;
    const warning =
      activeCount > 0
        ? `⚠️ 선택한 퀴즈 중 ${activeCount}개는 게임 기록(참가자/점수)이 있습니다. 삭제하면 기록이 복구 불가능하게 사라집니다.\n\n`
        : "";
    if (!confirm(`${warning}선택한 퀴즈 ${ids.length}개를 삭제하시겠습니까?`)) return;

    setBusy(true);
    setError(null);
    const result = await deleteQuizzesAction(ids);
    setBusy(false);
    if (!result.success) {
      setError(result.error);
      return;
    }
    setSelected(new Set());
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ModeFilterDropdown selectedModes={selectedModes} onToggle={toggleModeFilter} />
        {quizzes.length > 0 && (
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1 text-xs text-zinc-500">
              <input
                type="checkbox"
                checked={
                  visibleQuizzes.length > 0 && selected.size === visibleQuizzes.length
                }
                onChange={toggleAll}
                className="h-3.5 w-3.5"
              />
              전체선택
            </label>
            <button
              type="button"
              onClick={handleDeleteSelected}
              disabled={busy || selected.size === 0}
              className="rounded-md border border-red-300 px-3 py-1.5 text-xs font-medium text-red-600 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              선택 삭제 ({selected.size})
            </button>
          </div>
        )}
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}

      {quizzes.length === 0 ? (
        <p className="text-sm text-zinc-400">아직 만든 퀴즈가 없습니다.</p>
      ) : visibleQuizzes.length === 0 ? (
        <p className="text-sm text-zinc-400">선택한 유형에 해당하는 퀴즈가 없습니다.</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {visibleQuizzes.map((quiz) => (
            <QuizCard
              key={quiz.id}
              quiz={quiz}
              checked={selected.has(quiz.id)}
              onToggle={() => toggle(quiz.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function ModeFilterDropdown({
  selectedModes,
  onToggle,
}: {
  selectedModes: Set<QuizMode>;
  onToggle: (mode: QuizMode) => void;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handleClickOutside(e: MouseEvent) {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  const label =
    selectedModes.size === 0
      ? "퀴즈 유형: 전체"
      : selectedModes.size === 1
        ? `퀴즈 유형: ${MODE_SECTIONS.find((s) => selectedModes.has(s.mode))!.title}`
        : `퀴즈 유형: ${selectedModes.size}개 선택`;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1.5 rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-700 transition-colors hover:bg-zinc-50"
      >
        {label}
        <span className="text-xs text-zinc-400">{open ? "▲" : "▼"}</span>
      </button>
      {open && (
        <div className="absolute left-0 top-full z-10 mt-1 w-44 rounded-md border border-zinc-200 bg-white p-2 shadow-md">
          {MODE_SECTIONS.map((section) => (
            <label
              key={section.mode}
              className="flex items-center gap-2 rounded px-2 py-1.5 text-sm text-zinc-700 hover:bg-zinc-50"
            >
              <input
                type="checkbox"
                checked={selectedModes.has(section.mode)}
                onChange={() => onToggle(section.mode)}
                className="h-3.5 w-3.5"
              />
              {section.title}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

function QuizCard({
  quiz,
  checked,
  onToggle,
}: {
  quiz: QuizListItem;
  checked: boolean;
  onToggle: () => void;
}) {
  const mode = quiz.mode;
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-zinc-200 bg-white px-4 py-3">
      {/* min-h matches SOLO/GROUP's two-line badge height so this top row
          is the same height across every mode -- NORMAL/TEAM's one-line
          badge would otherwise make their row (and so the whole card)
          shorter than SOLO/GROUP's. */}
      <div className="flex min-h-[34px] items-center gap-2">
        <input
          type="checkbox"
          checked={checked}
          onChange={onToggle}
          className="h-3.5 w-3.5 shrink-0"
        />
        <div className="flex items-center gap-2">
          <p className="font-medium text-zinc-900">{quiz.title}</p>
          <span
            className={`whitespace-pre-line rounded-full px-2 py-0.5 text-center text-xs font-medium leading-tight ${BADGE_CLASS[mode]}`}
          >
            {BADGE_LABEL[mode]}
          </span>
        </div>
      </div>

      {mode === "GROUP" || mode === "SOLO" || mode === "MATH_GAME" ? (
        <GroupModeQuizRowActions quizId={quiz.id} rooms={quiz.rooms} />
      ) : (
        <QuizListActions
          quizId={quiz.id}
          mode={mode}
          rooms={quiz.rooms}
          questionCount={quiz.questionCount}
        />
      )}
    </div>
  );
}
