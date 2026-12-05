import Link from "next/link";

// Entry point for the "수학게임" button -- picks which sub-game to set
// up. 야구게임/사칙연산 데블스플랜/큐브 공간지각 are all implemented.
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

        <Link
          href="/admin/rooms/new-cube"
          className="rounded-xl border-2 border-zinc-300 p-6 transition-colors hover:border-zinc-900"
        >
          <p className="text-lg font-medium text-zinc-900">큐브 공간지각</p>
          <p className="mt-1 text-sm text-zinc-500">
            앞/옆/위 모습을 보고 큐브 개수를 맞히는 게임
          </p>
        </Link>

        <Link
          href="/admin/rooms/new-devils-plan"
          className="rounded-xl border-2 border-zinc-300 p-6 transition-colors hover:border-zinc-900"
        >
          <p className="text-lg font-medium text-zinc-900">사칙연산 데블스플랜</p>
          <p className="mt-1 text-sm text-zinc-500">
            9개의 숫자/연산자 조합으로 목표 숫자를 만드는 게임
          </p>
        </Link>

        <Link
          href="/admin/rooms/new-math-tower"
          className="rounded-xl border-2 border-zinc-300 p-6 transition-colors hover:border-zinc-900"
        >
          <p className="text-lg font-medium text-zinc-900">수식의탑</p>
          <p className="mt-1 text-sm text-zinc-500">
            블록을 층층이 쌓아 목표 숫자를 만드는 게임, 누구든 동시에 제출할 수 있어요
          </p>
        </Link>
      </div>
    </div>
  );
}
