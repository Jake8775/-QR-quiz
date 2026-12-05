"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { QuizMode } from "@/types/database.types";
import type { QuizListItem } from "../queries";
import { deleteQuizzesAction } from "../quizzes/actions";
import {
  TOP_LEVEL_ORDER,
  TOP_LEVEL_LABEL,
  TOP_LEVEL_MODES,
  topLevelGameTypeOf,
  type TopLevelGameType,
} from "@/lib/modeGroups";
import { QuizListActions } from "./QuizListActions";
import { GroupModeQuizRowActions } from "./GroupModeQuizRowActions";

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
type TeamFilter = "ALL" | "INDIVIDUAL" | "TEAM";

export function QuizListGrid({ quizzes }: { quizzes: QuizListItem[] }) {
  const router = useRouter();
  // Still keyed by the underlying 5-value QuizMode (filtering logic is
  // unchanged) -- ModeFilterDropdown below just renders 3 top-level
  // checkboxes that each toggle their whole QuizMode set at once (R:
  // 3개 유형으로 운영 -- 진행자출제전/참가자출제전/두뇌게임).
  const [selectedModes, setSelectedModes] = useState<Set<QuizMode>>(new Set());
  const [teamFilter, setTeamFilter] = useState<TeamFilter>("ALL");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const visibleQuizzes = quizzes.filter((q) => {
    if (selectedModes.size > 0 && !selectedModes.has(q.mode)) return false;
    if (teamFilter === "TEAM" && !q.isTeamMode) return false;
    if (teamFilter === "INDIVIDUAL" && q.isTeamMode) return false;
    return true;
  });

  function toggleTopLevelFilter(type: TopLevelGameType) {
    const modesInType = TOP_LEVEL_MODES[type];
    setSelectedModes((prev) => {
      const next = new Set(prev);
      const allSelected = modesInType.every((m) => next.has(m));
      for (const m of modesInType) {
        if (allSelected) next.delete(m);
        else next.add(m);
      }
      return next;
    });
    // Switching the filter can hide already-selected quizzes -- clearing
    // the selection here avoids a hidden card getting force-deleted by
    // "선택 삭제" without the presenter seeing it in the list anymore.
    setSelected(new Set());
  }

  function handleTeamFilterChange(next: TeamFilter) {
    setTeamFilter(next);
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
        <div className="flex flex-wrap items-center gap-2">
          <ModeFilterDropdown selectedModes={selectedModes} onToggle={toggleTopLevelFilter} />
          <TeamFilterDropdown value={teamFilter} onChange={handleTeamFilterChange} />
        </div>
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

// 3 top-level checkboxes (진행자출제전/참가자출제전/두뇌게임) instead of the
// 5 underlying QuizMode values -- checking one toggles its whole
// QuizMode set at once via onToggle (see toggleTopLevelFilter).
// selectedModes is still a Set<QuizMode> (unchanged filtering logic);
// "checked" here just reports whether every mode in that top-level
// type happens to be selected.
function ModeFilterDropdown({
  selectedModes,
  onToggle,
}: {
  selectedModes: Set<QuizMode>;
  onToggle: (type: TopLevelGameType) => void;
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

  const selectedTypes = TOP_LEVEL_ORDER.filter((type) =>
    TOP_LEVEL_MODES[type].every((m) => selectedModes.has(m)),
  );

  const label =
    selectedTypes.length === 0
      ? "퀴즈 유형: 전체"
      : selectedTypes.length === 1
        ? `퀴즈 유형: ${TOP_LEVEL_LABEL[selectedTypes[0]]}`
        : `퀴즈 유형: ${selectedTypes.length}개 선택`;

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
          {TOP_LEVEL_ORDER.map((type) => (
            <label
              key={type}
              className="flex items-center gap-2 rounded px-2 py-1.5 text-sm text-zinc-700 hover:bg-zinc-50"
            >
              <input
                type="checkbox"
                checked={selectedTypes.includes(type)}
                onChange={() => onToggle(type)}
                className="h-3.5 w-3.5"
              />
              {TOP_LEVEL_LABEL[type]}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

// Single-select radio dropdown (전체/개인전/팀전) sitting next to
// ModeFilterDropdown -- mirrors its button+panel structure but with
// radio buttons since 개인전/팀전/전체 are mutually exclusive, unlike the
// mode filter's multi-select checkboxes.
function TeamFilterDropdown({
  value,
  onChange,
}: {
  value: "ALL" | "INDIVIDUAL" | "TEAM";
  onChange: (value: "ALL" | "INDIVIDUAL" | "TEAM") => void;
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

  const options: { value: "ALL" | "INDIVIDUAL" | "TEAM"; label: string }[] = [
    { value: "ALL", label: "전체" },
    { value: "INDIVIDUAL", label: "개인전" },
    { value: "TEAM", label: "팀전" },
  ];
  const label = `개인전/팀전: ${options.find((o) => o.value === value)!.label}`;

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
        <div className="absolute left-0 top-full z-10 mt-1 w-36 rounded-md border border-zinc-200 bg-white p-2 shadow-md">
          {options.map((option) => (
            <label
              key={option.value}
              className="flex items-center gap-2 rounded px-2 py-1.5 text-sm text-zinc-700 hover:bg-zinc-50"
            >
              <input
                type="radio"
                name="team-filter"
                checked={value === option.value}
                onChange={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
                className="h-3.5 w-3.5"
              />
              {option.label}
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
  const topLevel = topLevelGameTypeOf(mode);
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
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-medium text-zinc-900">{quiz.title}</p>
          <span
            className={`whitespace-pre-line rounded-full px-2 py-0.5 text-center text-xs font-medium leading-tight ${BADGE_CLASS[mode]}`}
          >
            {BADGE_LABEL[mode]}
          </span>
          {/* Second, independent badge (R: 생성된 방의 마커에 개인전인지
              팀전인지 추가 정보가 있으면 좋겠네) -- topLevel's own badge
              above already distinguishes 진행자출제전/참가자출제전/두뇌게임,
              this one separately marks 개인전 vs 팀전 within that type. */}
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-medium ${
              quiz.isTeamMode
                ? "bg-purple-100 text-purple-700"
                : "bg-zinc-100 text-zinc-600"
            }`}
          >
            {quiz.isTeamMode ? "팀전" : "개인전"}
          </span>
        </div>
      </div>
      <p className="-mt-2 text-xs text-zinc-400">{TOP_LEVEL_LABEL[topLevel]}</p>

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
