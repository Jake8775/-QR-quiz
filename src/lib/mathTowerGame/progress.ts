import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";

export type ProgressRow = {
  answer_id: string;
  participant_id: string;
  group_id: string | null;
};

// Single query shared by the participant/presenter polling routes and
// the submit route's end-condition(B) check -- avoids each caller
// re-querying math_tower_answer_progress separately. This table has
// zero RLS policies (see migration), so every caller must already hold
// an admin client.
export async function fetchRoundProgressRows(
  admin: ReturnType<typeof createAdminClient>,
  runId: string,
  roundIndex: number,
): Promise<ProgressRow[]> {
  const { data } = await admin
    .from("math_tower_answer_progress")
    .select("answer_id, participant_id, group_id")
    .eq("run_id", runId)
    .eq("round_index", roundIndex);
  return data ?? [];
}

// This participant's own progress (individual mode) -- DISTINCT
// answer_id count + the displayExpression of each solved combo (R:
// 본인이 맞춘 정답 표시 + N/전체 진행률). answerId travels alongside
// displayExpression so callers can cross-reference "which of the
// round's full answer rows did I personally solve" (R: 참가자 화면에서
// 내가 맞춘 정답과 못맞춘 정답을 색으로 구분).
export function participantSolvedCombos(
  rows: ProgressRow[],
  participantId: string,
  displayExpressionByAnswerId: Map<string, string>,
): { answerId: string; displayExpression: string }[] {
  const solvedAnswerIds = new Set(
    rows.filter((r) => r.participant_id === participantId).map((r) => r.answer_id),
  );
  return [...solvedAnswerIds].map((id) => ({
    answerId: id,
    displayExpression: displayExpressionByAnswerId.get(id) ?? "",
  }));
}

// This team's shared progress (team mode) -- ANY member's solve counts
// for the whole team (R: 같은팀원이 맞춘 정답이 보여야되고... 내가 맞추면
// 팀이 맞췄다고 인정).
export function teamSolvedCombos(
  rows: ProgressRow[],
  groupId: string,
  displayExpressionByAnswerId: Map<string, string>,
): { answerId: string; displayExpression: string }[] {
  const solvedAnswerIds = new Set(rows.filter((r) => r.group_id === groupId).map((r) => r.answer_id));
  return [...solvedAnswerIds].map((id) => ({
    answerId: id,
    displayExpression: displayExpressionByAnswerId.get(id) ?? "",
  }));
}

export type TopProgress = { solvedCount: number; names: string[] };

// Presenter's "현재 1등" -- the participant(s) (individual mode) or
// team(s) (team mode) with the highest DISTINCT answer_id count this
// round. Ties show every tied name (R: 동점이면 전원 표시). A 0-solved
// leaderboard reports solvedCount:0 with names:[] -- the caller (status
// route/UI) renders "닉네임 없이 숫자만" in that case (R: 0/4인 경우는
// 닉네임 안쓰는거다). Round-scoped and reset on round change (R: 해당
// 라운드 기준으로 현재 1등인거다) -- callers already pass only this
// round's rows via fetchRoundProgressRows.
function buildTopProgress(
  rows: ProgressRow[],
  keyOf: (row: ProgressRow) => string | null,
  nameById: Map<string, string>,
): TopProgress {
  const solvedByKey = new Map<string, Set<string>>();
  for (const row of rows) {
    const key = keyOf(row);
    if (key === null) continue;
    const set = solvedByKey.get(key) ?? new Set<string>();
    set.add(row.answer_id);
    solvedByKey.set(key, set);
  }

  let bestCount = 0;
  for (const set of solvedByKey.values()) {
    if (set.size > bestCount) bestCount = set.size;
  }
  if (bestCount === 0) return { solvedCount: 0, names: [] };

  const names: string[] = [];
  for (const [key, set] of solvedByKey) {
    if (set.size === bestCount) names.push(nameById.get(key) ?? "알수없음");
  }
  return { solvedCount: bestCount, names };
}

export function topIndividualProgress(
  rows: ProgressRow[],
  nicknameById: Map<string, string>,
): TopProgress {
  return buildTopProgress(rows, (r) => r.participant_id, nicknameById);
}

export function topTeamProgress(rows: ProgressRow[], teamNameById: Map<string, string>): TopProgress {
  return buildTopProgress(rows, (r) => r.group_id, teamNameById);
}

// End condition (B): "모든 참가자/팀이 각자 전체 조합을 다 맞춘 경우" (R:
// 모든 참가자가 모든 정답 조합을 다 맞춘 경우) -- requires at least one
// participant/team to exist; an empty room never satisfies this.
function allKeysReachedTotal(
  rows: ProgressRow[],
  keyOf: (row: ProgressRow) => string | null,
  keys: string[],
  totalAnswerCount: number,
): boolean {
  if (keys.length === 0 || totalAnswerCount === 0) return false;
  const solvedByKey = new Map<string, Set<string>>();
  for (const row of rows) {
    const key = keyOf(row);
    if (key === null) continue;
    const set = solvedByKey.get(key) ?? new Set<string>();
    set.add(row.answer_id);
    solvedByKey.set(key, set);
  }
  return keys.every((key) => (solvedByKey.get(key)?.size ?? 0) >= totalAnswerCount);
}

export function haveAllParticipantsFinished(
  rows: ProgressRow[],
  participantIds: string[],
  totalAnswerCount: number,
): boolean {
  return allKeysReachedTotal(rows, (r) => r.participant_id, participantIds, totalAnswerCount);
}

export function haveAllTeamsFinished(
  rows: ProgressRow[],
  groupIds: string[],
  totalAnswerCount: number,
): boolean {
  return allKeysReachedTotal(rows, (r) => r.group_id, groupIds, totalAnswerCount);
}
