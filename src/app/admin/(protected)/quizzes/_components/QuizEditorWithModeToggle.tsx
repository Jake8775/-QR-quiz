"use client";

import { useState } from "react";
import { QuizEditor } from "./QuizEditor";

type ToggleMode = "NORMAL" | "TEAM";

// Thin wrapper around the existing QuizEditor (NORMAL/TEAM already
// share it -- see QuizEditor.tsx's mode prop) that adds the one thing
// it was missing: a 개인전/팀전 toggle at the very top, so the
// presenter picks the mode on this single page instead of via two
// separate /quizzes/new vs /quizzes/new-team routes (R: 퀴즈 생성시 제일
// 상단에서 개인전인지 팀전인지 선택하고 다른건 하던대로 하면 되는거잖아).
// Deliberately NOT keyed by mode -- NORMAL and TEAM share the exact
// same title/question-draft shape (mode only changes the heading text
// and which value gets passed to saveQuizAction), so a presenter
// toggling back and forth while drafting must not lose anything they
// already typed (R: 공유할수 있는 정보는 왔다갔다 하더라도 보존되어야지).
// QuizEditor keeps its own mx-auto max-w-2xl px-4 py-8 wrapper untouched
// (so the standalone /new, /new-team routes still render identically)
// -- this just adds a small toggle strip above it with matching
// horizontal alignment.
export function QuizEditorWithModeToggle() {
  const [mode, setMode] = useState<ToggleMode>("NORMAL");

  return (
    <div className="mx-auto max-w-2xl px-4 pt-6">
      <div className="flex w-fit items-center gap-1 rounded-md border border-zinc-300 p-0.5 text-sm">
        <button
          type="button"
          onClick={() => setMode("NORMAL")}
          className={
            mode === "NORMAL"
              ? "rounded-sm bg-zinc-900 px-3 py-1.5 text-white"
              : "rounded-sm px-3 py-1.5 text-zinc-600 hover:bg-zinc-100"
          }
        >
          개인전
        </button>
        <button
          type="button"
          onClick={() => setMode("TEAM")}
          className={
            mode === "TEAM"
              ? "rounded-sm bg-zinc-900 px-3 py-1.5 text-white"
              : "rounded-sm px-3 py-1.5 text-zinc-600 hover:bg-zinc-100"
          }
        >
          팀전
        </button>
      </div>
      <QuizEditor initialData={null} mode={mode} />
    </div>
  );
}
