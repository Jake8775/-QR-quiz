"use client";

// Shared "조 개수" field, always rendered regardless of 개인전/팀전
// (R: 모든 입력항목을 다 표시해놓고 팀전 누를경우 개인전에서만 입력 가능한
// 항목은 비활성화시키고... 팀전에서만 입력이 필요합니다 라고 안내해주면
// 되잖아). Previously this field was conditionally rendered only when
// teamMode was true, which made the form's layout jump every time the
// toggle was flipped and made it unclear what disappeared. Disabling
// it instead keeps the form's shape stable across the toggle.
export function GroupCountField({
  teamMode,
  value,
  onChange,
  teamNote,
}: {
  teamMode: boolean;
  value: number;
  onChange: (count: number) => void;
  // Game-specific blurb shown only in team mode -- defaults to the
  // "개인 순위 + 팀 평균" wording that's accurate for baseball/cube/
  // devils-plan(수식완성)/participant-authored modes, but math-tower's
  // team mode has no individual scores at all and sums team points
  // directly rather than averaging (R: 팀전에서는 개인의 점수가 따로
  // 없어야 해), so its caller must override this with its own note
  // instead of inheriting the wrong default (same override pattern as
  // TeamModeToggle's teamNote).
  teamNote?: string;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-sm text-zinc-700">조 개수</span>
      <input
        type="number"
        min={2}
        max={20}
        value={value}
        disabled={!teamMode}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-24 rounded-md border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-500 disabled:bg-zinc-100 disabled:text-zinc-400"
      />
      <span className="text-xs text-zinc-400">
        {teamMode
          ? teamNote ?? "팀전에서는 개인 순위와 함께 팀 평균 점수도 보여줍니다"
          : "팀전에서만 입력이 필요합니다"}
      </span>
    </label>
  );
}
