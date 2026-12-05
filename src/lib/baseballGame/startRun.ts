import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { createClient } from "@/lib/supabase/server";
import { shuffle } from "@/lib/shuffle";
import { buildActiveTurnFields } from "./turnAssignment";

type Participant = { id: string; group_id: string | null };

// Team mode: teams go in round-robin order (one seat per team, cycling
// through teams, same interleaving algorithm as groupMode/startRun.ts'
// flattenAndStart -- team order is shuffled, each team's own members
// keep their join order, and a team that runs out of members is simply
// skipped for the rest of the cycle). Ungrouped participants (group_id
// null -- shouldn't normally happen once team mode's PIN-join flow has
// run, but handled defensively) are treated as their own one-member
// "team" so nobody silently loses a turn. The resulting seat_number
// values are consumed by turnOrder.ts's nextSeatParticipantId, which
// only ever reads them as a plain ascending sequence -- it has no idea
// this ordering came from team interleaving, so no turn-transition code
// needs to change for this to work.
function buildTeamInterleavedOrder(participants: Participant[]): Participant[] {
  const byGroup = new Map<string, Participant[]>();
  for (const p of participants) {
    const key = p.group_id ?? `__solo_${p.id}`;
    const list = byGroup.get(key) ?? [];
    list.push(p);
    byGroup.set(key, list);
  }
  const shuffledKeys = shuffle([...byGroup.keys()]);
  const queues = shuffledKeys.map((key) => [...byGroup.get(key)!]);
  const flattened: Participant[] = [];
  let remaining = participants.length;
  while (remaining > 0) {
    for (const queue of queues) {
      const next = queue.shift();
      if (next) {
        flattened.push(next);
        remaining--;
      }
    }
  }
  return flattened;
}

// Assigns seat_number 0..N-1 (one-time, at game start -- never
// re-derived afterward, see turnOrder.ts): by join order in individual
// mode (unchanged from before teamMode existed), or by team-interleaved
// order when teamMode is true. Points baseball_game_state at seat 0 for
// the first turn (TURN_ACTIVE, deadline running immediately -- no
// separate "정답시도?" claim step), then flips quiz_runs.status to
// QUESTION_OPEN the same way openQuestion() does for every other mode
// (re-interpreted here as "game in progress" -- see the plan's
// state-machine note; no run_questions row is ever created for this
// mode).
export async function startBaseballRun(
  supabase: Awaited<ReturnType<typeof createClient>>,
  runId: string,
  teamMode: boolean = false,
): Promise<{ error?: string; status?: number }> {
  const { data: participants } = await supabase
    .from("participants")
    .select("id, group_id")
    .eq("run_id", runId)
    .order("joined_at", { ascending: true });
  if (!participants || participants.length === 0) {
    return { error: "참가자가 없습니다", status: 409 };
  }

  const orderedParticipants = teamMode
    ? buildTeamInterleavedOrder(participants)
    : participants;

  const admin = createAdminClient();

  for (let i = 0; i < orderedParticipants.length; i++) {
    const { error } = await admin
      .from("participants")
      .update({ seat_number: i })
      .eq("id", orderedParticipants[i].id);
    if (error) {
      return { error: "참가자 순서 배정에 실패했습니다", status: 500 };
    }
  }

  const { data: run } = await admin
    .from("quiz_runs")
    .select("state_version")
    .eq("id", runId)
    .maybeSingle();
  if (!run) {
    return { error: "not found", status: 404 };
  }

  const { data: settings } = await admin
    .from("baseball_settings")
    .select("time_limit_seconds")
    .eq("run_id", runId)
    .maybeSingle();
  if (!settings) {
    return { error: "not found", status: 404 };
  }

  const { error: stateError } = await admin
    .from("baseball_game_state")
    .update({
      ...buildActiveTurnFields(orderedParticipants[0].id, settings.time_limit_seconds),
      updated_at: new Date().toISOString(),
    })
    .eq("run_id", runId);
  if (stateError) {
    return { error: "게임 시작에 실패했습니다", status: 500 };
  }

  const { error: runError } = await admin
    .from("quiz_runs")
    .update({
      status: "QUESTION_OPEN",
      started_at: new Date().toISOString(),
      state_version: run.state_version + 1,
    })
    .eq("id", runId);
  if (runError) {
    return { error: "게임 시작에 실패했습니다", status: 500 };
  }

  return {};
}
