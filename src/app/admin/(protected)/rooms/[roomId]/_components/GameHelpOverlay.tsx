"use client";

// Shared full-screen "게임 설명" shell for all 4 brain games (baseball/
// cube/devils-plan/math-tower). Presenter-only toggle, purely client
// state (no DB/server round-trip) -- opening it fully covers whatever
// was in that spot (the individual-mode participant grid, OR the
// team-mode PIN dashboard -- hence the button says "닫기", not
// "참가자 목록으로 돌아가기", since in team mode what's hidden is the PIN
// screen, not a participant list), since the user explicitly
// prioritized the rule explanation over keeping either visible
// ("문제 푸는법 설명이 더 중요하다") and can just close it again to check
// on arrivals. Background polling for the participant/group list keeps
// running underneath regardless of this toggle, so closing it always
// shows the latest state.
//
// Each game supplies its own example content (exampleNode, reusing its
// existing setup-wizard preview component) and explanation text
// (howToSolveText) -- this component only owns the toggle button, the
// overlay chrome, and the responsive 2-col/1-col layout.
export function GameHelpToggleButton({
  open,
  onToggle,
}: {
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-100"
    >
      {open ? "닫기" : "게임 설명"}
    </button>
  );
}

export function GameHelpOverlay({
  title,
  exampleNode,
  howToSolveText,
  onClose,
}: {
  title: string;
  exampleNode: React.ReactNode;
  howToSolveText: string;
  onClose: () => void;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-white px-6 py-8">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-xl font-semibold text-zinc-900">{title} 설명</h1>
        <GameHelpToggleButton open onToggle={onClose} />
      </div>

      <div className="mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 gap-10 lg:grid-cols-2">
        <div>
          <p className="mb-3 text-lg font-medium text-zinc-500">예시 문제</p>
          {exampleNode}
        </div>

        <div>
          <p className="mb-3 text-lg font-medium text-zinc-500">푸는 법</p>
          <div className="whitespace-pre-line text-xl leading-relaxed text-zinc-800">
            {howToSolveText}
          </div>
        </div>
      </div>
    </div>
  );
}
