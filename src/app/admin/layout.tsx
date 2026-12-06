// Pins the admin/presenter area to a fixed light background+text color,
// overriding the OS dark-mode variables from globals.css. Every lobby/
// dashboard screen's root wrapper (LobbyClient.tsx 등) has no explicit
// background class and so was inheriting body's --background/
// --foreground -- on a phone in dark mode that flips to near-black,
// and since zero `dark:` Tailwind variants exist anywhere in this app,
// all the zinc-900/zinc-500 text classes stayed dark-on-dark and became
// unreadable (R: 폰으로 진행자할 때 글씨가 배경색과 비슷해서 안 보임 --
// 참가자 화면은 각 요소가 bg-white/bg-zinc-50 카드로 감싸져 있어 문제
// 없었고, 진행자 화면만 겪는 문제로 확인됨). Scoped to /admin only --
// participant screens and globals.css itself are untouched.
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-white text-zinc-900">{children}</div>;
}
