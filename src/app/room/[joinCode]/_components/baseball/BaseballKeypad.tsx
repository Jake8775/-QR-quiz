"use client";

const DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"];

// Pure number-pad: 0-9 + clear + submit, no S/B/O buttons -- the server
// always computes Strike/Ball/Out (R3). Digits already used are
// disabled as a client-side hint; the server re-validates distinctness
// regardless (guessSchema).
export function BaseballKeypad({
  digitCount,
  value,
  onChange,
  onSubmit,
  disabled,
}: {
  digitCount: number;
  value: string;
  onChange: (next: string) => void;
  onSubmit: () => void;
  disabled: boolean;
}) {
  function pressDigit(d: string) {
    if (disabled) return;
    if (value.length >= digitCount) return;
    if (value.includes(d)) return;
    onChange(value + d);
  }

  function pressClear() {
    if (disabled) return;
    onChange("");
  }

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="flex gap-2">
        {Array.from({ length: digitCount }, (_, i) => (
          <div
            key={i}
            className="flex h-12 w-10 items-center justify-center rounded-md border-2 border-zinc-300 text-xl font-bold text-zinc-900"
          >
            {value[i] ?? ""}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-5 gap-2">
        {DIGITS.map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => pressDigit(d)}
            disabled={disabled || value.includes(d) || value.length >= digitCount}
            className="h-12 w-12 rounded-md border border-zinc-300 bg-white text-lg font-semibold text-zinc-900 transition-colors hover:bg-zinc-100 disabled:opacity-30"
          >
            {d}
          </button>
        ))}
        <button
          type="button"
          onClick={pressClear}
          disabled={disabled || value.length === 0}
          className="h-12 w-12 rounded-md border border-zinc-300 bg-white text-sm font-medium text-zinc-500 transition-colors hover:bg-zinc-100 disabled:opacity-30"
        >
          지우기
        </button>
      </div>

      <button
        type="button"
        onClick={onSubmit}
        disabled={disabled || value.length !== digitCount}
        className="w-full rounded-md bg-zinc-900 px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-50"
      >
        제출하기
      </button>
    </div>
  );
}
