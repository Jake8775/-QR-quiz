import type { QuestionDraft } from "@/lib/validation/quiz";

export type MemberSnapshotEntry = { participantId: string; nickname: string };

// groups.member_snapshot comes back untyped from the Supabase client
// (this codebase's clients aren't instantiated with the Database
// generic), so `?? []` alone can infer `never[]` under strict mode --
// this helper gives every call site one explicit, correct shape.
export function memberNicknames(
  snapshot: MemberSnapshotEntry[] | null | undefined,
): string[] {
  return (snapshot ?? []).map((m) => m.nickname);
}

// Shared by the presenter's QuestionDashboard/LeaderboardDashboard and
// the participant's AuthoringGroupBanner for the "출제: {name} - {members}"
// line. SOLO mode names each 1-person "group" after the participant's
// own nickname at join time (room/[joinCode]/actions.ts: name: nickname),
// so without this, that case rendered "출제: 아빠 - 아빠" (R: 닉네임이
// 아빠라면 아빠 - 아빠 이런식으로 이중으로 보여주는 버그). GROUP mode's
// names ("1조" 등) are picked independently at room-creation time, so this
// only ever collapses the SOLO case -- a GROUP team of several members
// never matches this condition.
export function formatAuthoringLabel(group: { name: string; members: string[] }): string {
  const isSameAsSoleName = group.members.length === 1 && group.members[0] === group.name;
  return isSameAsSoleName ? group.members[0] : `${group.name} - ${group.members.join(", ")}`;
}

// A group_question_slots row has no time limit or max/min points (those
// are set once, run-wide, in group_mode_settings/solo_mode_settings) and
// no slot-reordering concept, but its content shape (question text +
// options + correct answer) is otherwise identical to a QuestionDraft --
// so slots round-trip through the exact same QuestionCard/OptionRow/
// questionDraftSchema the normal-mode editor uses, padding in placeholder
// values that are never read or persisted.
const PLACEHOLDER_TIME_LIMIT = 30;
const PLACEHOLDER_MAX_POINTS = 1000;
const PLACEHOLDER_MIN_POINTS = 300;

export type SlotRow = {
  id: string;
  slot_index: number;
  question_text: string;
  options: { tempId: string; optionText: string }[];
  correct_option_temp_id: string | null;
};

// Client-side shape (matches GET /room/[joinCode]/group/workspace's JSON).
export type ClientSlot = {
  id: string;
  questionText: string;
  options: { tempId: string; optionText: string }[];
  correctOptionTempId: string | null;
};

// optionsCount is the presenter-fixed option count for this run (GROUP's
// group_mode_settings.options_count / SOLO's solo_mode_settings.options_
// count) -- an empty slot is padded to exactly that many options instead
// of a hardcoded 2, so every author starts from the same-size question
// and (with QuestionCard's lockOptionCount) can't change it.
export function slotToDraft(slot: ClientSlot, optionsCount: number): QuestionDraft {
  const options =
    slot.options.length > 0
      ? slot.options
      : Array.from({ length: optionsCount }, () => ({
          tempId: crypto.randomUUID(),
          optionText: "",
        }));
  return {
    tempId: slot.id,
    questionText: slot.questionText,
    timeLimitSeconds: PLACEHOLDER_TIME_LIMIT,
    maxPoints: PLACEHOLDER_MAX_POINTS,
    minPoints: PLACEHOLDER_MIN_POINTS,
    options,
    correctOptionTempId: slot.correctOptionTempId ?? "",
  };
}

export function draftToSlotPayload(draft: QuestionDraft) {
  return {
    question_text: draft.questionText,
    options: draft.options,
    correct_option_temp_id: draft.correctOptionTempId || null,
  };
}

// Mirrors questionDraftSchema's invariants (>=2 options, no empty option
// text, a correct option actually among them) without round-tripping
// through zod -- used for cheap completion checks (submit gating,
// presenter dashboard counts) against raw DB rows.
export function isSlotComplete(slot: {
  question_text: string;
  options: unknown;
  correct_option_temp_id: string | null;
}): boolean {
  if (!slot.question_text.trim()) return false;
  if (!slot.correct_option_temp_id) return false;
  const options = Array.isArray(slot.options) ? slot.options : [];
  if (options.length < 2) return false;
  const hasEmptyOption = options.some(
    (o) => !o || typeof o !== "object" || !("optionText" in o) || !String(o.optionText).trim(),
  );
  if (hasEmptyOption) return false;
  const optionTexts = options.map((o) =>
    o && typeof o === "object" && "optionText" in o ? String(o.optionText).trim() : "",
  );
  if (new Set(optionTexts).size !== optionTexts.length) return false;
  const correctExists = options.some(
    (o) => o && typeof o === "object" && "tempId" in o && o.tempId === slot.correct_option_temp_id,
  );
  return correctExists;
}
