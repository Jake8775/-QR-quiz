import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";
import { resolveExpiredAttempt } from "./resolveExpiredAttempt";

export type ClaimResult =
  | { ok: true; expiresAt: string }
  | { ok: false; error: string; status: number };

// "정답시도?" claim logic -- shared by the claim route so the route
// itself stays a thin HTTP wrapper. Same race-serializing shape as
// devils-plan's inline claim logic: resolveExpiredAttempt first, then
// delete-expired-then-insert-on-conflict into cube_attempt_locks
// (unique(run_id) makes whichever concurrent insert lands first win
// outright), then CAS cube_game_state into CLAIMED -- compensating by
// deleting the lock row just inserted if that CAS loses the race.
export async function claimCubeAttempt(
  admin: ReturnType<typeof createAdminClient>,
  runId: string,
  participantId: string,
  timeLimitSeconds: number,
): Promise<ClaimResult> {
  const state = await resolveExpiredAttempt(admin, runId);
  if (!state) {
    return { ok: false, error: "not found", status: 404 };
  }
  if (state.round_status === "GAME_FINISHED") {
    return { ok: false, error: "게임이 종료되었습니다", status: 409 };
  }
  if (state.round_status === "ROUND_FINISHED") {
    return {
      ok: false,
      error: "이 라운드는 종료되었습니다. 진행자가 다음 라운드로 넘어가길 기다려주세요",
      status: 409,
    };
  }
  if (state.round_status === "CLAIMED") {
    return { ok: false, error: "다른 참가자가 이미 시도 중입니다", status: 409 };
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + timeLimitSeconds * 1000);

  await admin
    .from("cube_attempt_locks")
    .delete()
    .eq("run_id", runId)
    .lt("expires_at", now.toISOString());

  const { error: lockError } = await admin.from("cube_attempt_locks").insert({
    run_id: runId,
    holder_participant_id: participantId,
    round_index: state.current_round_index,
    acquired_at: now.toISOString(),
    expires_at: expiresAt.toISOString(),
  });
  if (lockError) {
    if (lockError.code === "23505") {
      return { ok: false, error: "다른 참가자가 이미 시도 중입니다", status: 409 };
    }
    return { ok: false, error: "시도권 획득에 실패했습니다", status: 500 };
  }

  const { data: updated, error: updateError } = await admin
    .from("cube_game_state")
    .update({
      round_status: "CLAIMED",
      holder_participant_id: participantId,
      claimed_at: now.toISOString(),
      claim_expires_at: expiresAt.toISOString(),
      status_version: state.status_version + 1,
      updated_at: now.toISOString(),
    })
    .eq("run_id", runId)
    .eq("status_version", state.status_version)
    .eq("round_status", "OPEN")
    .select("run_id")
    .maybeSingle();
  if (updateError || !updated) {
    // Compensate: the lock row was inserted but the game_state CAS lost
    // the race -- roll back the lock so a stuck "phantom holder" never
    // blocks future attempts.
    await admin
      .from("cube_attempt_locks")
      .delete()
      .eq("run_id", runId)
      .eq("holder_participant_id", participantId);
    return { ok: false, error: "다른 요청과 충돌했습니다. 다시 시도해주세요", status: 409 };
  }

  return { ok: true, expiresAt: expiresAt.toISOString() };
}
