"use client";

// Shared 개인전/팀전 toggle -- was previously copy-pasted nearly
// byte-for-byte across Baseball/Cube/DevilsPlanRoomSetupForm (see
// AGENTS.md's brain-game rules doc, "모듈화" section). Any future room
// setup form that needs this toggle should import this instead of
// re-copying the button markup.
export function TeamModeToggle({
  value,
  onChange,
  teamNote,
}: {
  value: boolean;
  onChange: (teamMode: boolean) => void;
  // Game-specific blurb shown only in team mode (e.g. baseball's turn
  // rotation, cube/devils-plan's team-average scoring) -- optional
  // since not every caller needs one.
  teamNote?: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-sm text-zinc-700">개인전 / 팀전</span>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => onChange(false)}
          className={`rounded-md border px-4 py-2 text-sm font-medium transition-colors ${
            !value
              ? "border-zinc-900 bg-zinc-900 text-white"
              : "border-zinc-300 text-zinc-700 hover:bg-zinc-100"
          }`}
        >
          개인전
        </button>
        <button
          type="button"
          onClick={() => onChange(true)}
          className={`rounded-md border px-4 py-2 text-sm font-medium transition-colors ${
            value
              ? "border-zinc-900 bg-zinc-900 text-white"
              : "border-zinc-300 text-zinc-700 hover:bg-zinc-100"
          }`}
        >
          팀전
        </button>
      </div>
      {teamNote && <span className="text-xs text-zinc-400">{value ? teamNote : " "}</span>}
    </div>
  );
}
