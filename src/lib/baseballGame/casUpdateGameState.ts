import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";

// Optimistic-concurrency update for baseball_game_state, with one retry
// against a freshly-read status_version if the first attempt loses the
// CAS race.
//
// Why this matters: guess/route.ts's own round-transition update used
// to check only for a real Postgrest error and ignore the possibility
// of the WHERE clause matching zero rows (a lost CAS race is not an
// error, just "0 rows updated"). Any concurrent poller calling
// resolveExpiredTurn (the presenter's 1s poll, every participant's
// 2.5s poll) can advance status_version mid-request if the turn's
// deadline happens to expire while this request is still doing its own
// async work (inserting the guess, inserting round_results) -- a very
// reachable window since players often submit close to the buzzer.
// When that happened, the guess/round_results rows were already
// committed (so the server "remembers" the correct answer), but the
// round never advanced and the client was falsely told isWin success --
// exactly the "맞췄는데 다음 라운드로 안 넘어가는" bug. One retry against
// the fresh version (re-deriving `fields` from the now-current state via
// `buildFields`) is enough: resolveExpiredTurn's timeout path never
// touches current_round_index, so the semantics this caller wants to
// apply are still valid against the new baseline.
export async function casUpdateGameState(
  admin: ReturnType<typeof createAdminClient>,
  runId: string,
  baselineVersion: number,
  buildFields: (version: number) => Record<string, unknown>,
): Promise<{ ok: true } | { ok: false; error: string }> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const version = attempt === 0 ? baselineVersion : await rereadVersion(admin, runId);
    if (version === null) return { ok: false, error: "상태를 확인할 수 없습니다" };

    const { data: updated, error } = await admin
      .from("baseball_game_state")
      .update({
        ...buildFields(version),
        status_version: version + 1,
        updated_at: new Date().toISOString(),
      })
      .eq("run_id", runId)
      .eq("status_version", version)
      .select("run_id")
      .maybeSingle();
    if (error) return { ok: false, error: "상태 변경에 실패했습니다" };
    if (updated) return { ok: true };
    // 0 rows affected: lost the CAS race -- retry once against a fresh
    // version read, instead of silently reporting success.
  }
  return { ok: false, error: "다른 요청과 충돌했습니다. 다시 시도해주세요" };
}

async function rereadVersion(
  admin: ReturnType<typeof createAdminClient>,
  runId: string,
): Promise<number | null> {
  const { data } = await admin
    .from("baseball_game_state")
    .select("status_version")
    .eq("run_id", runId)
    .maybeSingle();
  return data?.status_version ?? null;
}
