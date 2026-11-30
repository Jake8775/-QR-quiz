import Link from "next/link";

// Entry point for the "수학게임" button -- picks which sub-game to set
// up. Only 야구게임 is implemented; 큐브공간지각/사칙연산 데블스플랜 are
// disabled placeholders (plain <div>s, not <Link>s, so they're genuinely
// unclickable rather than just styled to look that way).
export default function NewMathGamePage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <h1 className="mb-6 text-lg font-semibold text-zinc-900">
        수학게임 — 종류 선택
      </h1>

      <div className="flex flex-col gap-4">
        <Link
          href="/admin/rooms/new-baseball"
          className="rounded-xl border-2 border-zinc-300 p-6 transition-colors hover:border-zinc-900"
        >
          <p className="text-lg font-medium text-zinc-900">야구게임</p>
          <p className="mt-1 text-sm text-zinc-500">
            숫자를 추측해서 Strike/Ball/Out을 맞히는 게임
          </p>
        </Link>

        <div className="cursor-not-allowed rounded-xl border-2 border-dashed border-zinc-200 p-6 text-zinc-400">
          <p className="flex items-center gap-2 text-lg font-medium">
            큐브 공간지각
            <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-500">
              준비 중
            </span>
          </p>
          <p className="mt-1 text-sm">앞/옆/위 모습을 보고 큐브 개수를 맞히는 게임</p>
        </div>

        <div className="cursor-not-allowed rounded-xl border-2 border-dashed border-zinc-200 p-6 text-zinc-400">
          <p className="flex items-center gap-2 text-lg font-medium">
            사칙연산 데블스플랜
            <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-500">
              준비 중
            </span>
          </p>
          <p className="mt-1 text-sm">9개의 숫자/연산자 조합으로 목표 숫자를 만드는 게임</p>
        </div>
      </div>
    </div>
  );
}
