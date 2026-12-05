import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { generateGroupPin } from "./pin";

// Extracted from team-actions.ts's createTeamRoomAction, which creates
// N already-CONFIRMED teams up front (no member drafting/review step --
// see that file's comment on why TEAM's groups start CONFIRMED). The
// MATH_GAME sub-games' team mode needs the exact same thing, so this
// is now shared instead of duplicated three more times. joinCode is
// checked against to avoid a team PIN accidentally matching the room's
// own join code; 23505 is postgres's unique_violation code, meaning
// only a PIN collision is retried -- any other insert error fails hard.
export async function createConfirmedGroups(
  admin: ReturnType<typeof createAdminClient>,
  runId: string,
  groupCount: number,
  joinCode: string,
): Promise<{ error?: string }> {
  for (let i = 1; i <= groupCount; i++) {
    let groupCreated = false;
    for (let attempt = 0; attempt < 5; attempt++) {
      const pin = generateGroupPin();
      if (pin === joinCode) continue;
      const { error } = await admin
        .from("groups")
        .insert({ run_id: runId, name: `${i}조`, pin, status: "CONFIRMED" });
      if (!error) {
        groupCreated = true;
        break;
      }
      if (error.code !== "23505") {
        return { error: "조 생성에 실패했습니다" };
      }
    }
    if (!groupCreated) {
      return { error: "조 PIN 생성에 실패했습니다. 다시 시도해주세요" };
    }
  }
  return {};
}
