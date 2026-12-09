"use client";

import { useState } from "react";
import type { QuestionDraft } from "@/lib/validation/quiz";
import { GroupRejectModal } from "./GroupRejectModal";
import { GroupMoveMemberModal } from "./GroupMoveMemberModal";
import { GroupSlotEditModal } from "./GroupSlotEditModal";
import { KickParticipantModal } from "./KickParticipantModal";

type GroupSlot = {
  id: string;
  slotIndex: number;
  questionText: string;
  options: { tempId: string; optionText: string }[];
  correctOptionTempId: string | null;
  complete: boolean;
  lockedBy: string | null;
  presenterComment: string | null;
  presenterEdited: boolean;
};

type GroupMember = { id: string; nickname: string; online: boolean };

type GroupData = {
  id: string;
  name: string;
  pin: string;
  status: "DRAFTING" | "SUBMITTED" | "CONFIRMED";
  statusVersion: number;
  rejectionComment: string | null;
  members: GroupMember[];
  slots: GroupSlot[];
  completeCount: number;
  totalSlots: number;
  lastActivityAt: string | null;
};

const STATUS_LABEL: Record<GroupData["status"], string> = {
  DRAFTING: "작성 중",
  SUBMITTED: "제출됨 (검토 중)",
  CONFIRMED: "확정됨",
};
const STATUS_BADGE_CLASS: Record<GroupData["status"], string> = {
  DRAFTING: "bg-zinc-200 text-zinc-700",
  SUBMITTED: "bg-amber-100 text-amber-800",
  CONFIRMED: "bg-green-100 text-green-800",
};

export function GroupModeLobbyDashboard({
  roomId,
  groups,
  allConfirmed,
  onChanged,
  onStart,
  startDisabled,
  startSubmitting,
  hideGroupMechanics = false,
  optionsCount,
  insufficientGroups,
}: {
  roomId: string;
  groups: GroupData[];
  allConfirmed: boolean;
  onChanged: () => void | Promise<void>;
  onStart: () => void;
  startDisabled: boolean;
  startSubmitting: boolean;
  // SOLO mode only -- each "group" is really just one participant, so
  // its PIN (never used to join -- SOLO has no PIN step) and its
  // "이동" button (moving a 1-person group's only member just renames
  // who's in which group, not a real reassignment) are both meaningless.
  // Defaults to false so GROUP mode's render is byte-identical.
  hideGroupMechanics?: boolean;
  // Presenter-fixed option count for this run -- passed through to the
  // direct-edit modal so a presenter edit can't change the count either.
  optionsCount: number;
  // True when fewer than 2 groups currently have any members -- mirrors
  // flattenAndStart's own "populated groups >= 2" gate so the presenter
  // sees why 게임 시작 is disabled instead of just "확정 안 된 조가 있나?".
  insufficientGroups: boolean;
}) {
  const [busyGroupId, setBusyGroupId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState<"confirm" | "unconfirm" | null>(null);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<GroupData | null>(null);
  const [moveTarget, setMoveTarget] = useState<{ member: GroupMember; fromGroup: GroupData } | null>(
    null,
  );
  const [editTarget, setEditTarget] = useState<{ group: GroupData; slot: GroupSlot } | null>(null);
  const [errorByGroupId, setErrorByGroupId] = useState<Record<string, string>>({});
  const [kickTarget, setKickTarget] = useState<{ member: GroupMember; group: GroupData } | null>(
    null,
  );
  const [kickSubmitting, setKickSubmitting] = useState(false);
  // Only one group's PIN is ever shown at a time -- this screen is beamed
  // via projector for all participants to see, so a revealed PIN must not
  // linger once the presenter moves on to announce the next group's.
  const [revealedPinGroupId, setRevealedPinGroupId] = useState<string | null>(null);

  async function callGroupAction(
    groupId: string,
    path: string,
    body?: unknown,
  ) {
    setBusyGroupId(groupId);
    setErrorByGroupId((prev) => ({ ...prev, [groupId]: "" }));
    try {
      const res = await fetch(`/api/admin/rooms/${roomId}/groups/${groupId}/${path}`, {
        method: "POST",
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorByGroupId((prev) => ({ ...prev, [groupId]: json.error ?? "요청에 실패했습니다" }));
        return;
      }
      await onChanged();
    } catch {
      setErrorByGroupId((prev) => ({ ...prev, [groupId]: "네트워크 오류가 발생했습니다" }));
    } finally {
      setBusyGroupId(null);
    }
  }

  // Bulk confirm/unconfirm: reuses the exact same per-group
  // confirm/unconfirm routes callGroupAction already calls (so the
  // status/version/run-status guards aren't duplicated), just looping
  // over every eligible group sequentially and refetching once at the
  // end instead of once per group (R: 일괄 승인/취소 버튼). A group that
  // flips state mid-loop (e.g. a member edits and resubmits while this
  // is running) simply has its individual call fail with whatever error
  // that route already returns -- the loop keeps going for the rest and
  // reports the count that failed, rather than aborting everything.
  async function handleBulkAction(action: "confirm" | "unconfirm") {
    const targetStatus = action === "confirm" ? "SUBMITTED" : "CONFIRMED";
    const targets = groups.filter((g) => g.status === targetStatus);
    if (targets.length === 0) return;

    setBulkBusy(action);
    setBulkError(null);
    let failureCount = 0;
    for (const group of targets) {
      try {
        const res = await fetch(`/api/admin/rooms/${roomId}/groups/${group.id}/${action}`, {
          method: "POST",
        });
        if (!res.ok) failureCount++;
      } catch {
        failureCount++;
      }
    }
    if (failureCount > 0) {
      setBulkError(`${failureCount}개 조 처리에 실패했습니다. 다시 시도해주세요`);
    }
    await onChanged();
    setBulkBusy(null);
  }

  async function handleForceReleaseLock(group: GroupData, slotId: string) {
    setBusyGroupId(group.id);
    setErrorByGroupId((prev) => ({ ...prev, [group.id]: "" }));
    try {
      const res = await fetch(
        `/api/admin/rooms/${roomId}/groups/${group.id}/lock/${slotId}/force-release`,
        { method: "POST" },
      );
      const json = await res.json();
      if (!res.ok) {
        setErrorByGroupId((prev) => ({ ...prev, [group.id]: json.error ?? "잠금 해제에 실패했습니다" }));
        return;
      }
      await onChanged();
    } catch {
      setErrorByGroupId((prev) => ({ ...prev, [group.id]: "네트워크 오류가 발생했습니다" }));
    } finally {
      setBusyGroupId(null);
    }
  }

  async function handleMoveMember(toGroupId: string) {
    if (!moveTarget) return;
    const { member, fromGroup } = moveTarget;
    setBusyGroupId(fromGroup.id);
    setErrorByGroupId((prev) => ({ ...prev, [fromGroup.id]: "" }));
    try {
      const res = await fetch(
        `/api/admin/rooms/${roomId}/groups/${fromGroup.id}/move-member`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ participantId: member.id, toGroupId }),
        },
      );
      const json = await res.json();
      if (!res.ok) {
        setErrorByGroupId((prev) => ({ ...prev, [fromGroup.id]: json.error ?? "이동에 실패했습니다" }));
        return;
      }
      setMoveTarget(null);
      await onChanged();
    } catch {
      setErrorByGroupId((prev) => ({ ...prev, [fromGroup.id]: "네트워크 오류가 발생했습니다" }));
    } finally {
      setBusyGroupId(null);
    }
  }

  async function handleKick({
    reason,
    deleteGroupContent,
  }: {
    reason: string;
    deleteGroupContent: boolean;
  }) {
    if (!kickTarget) return;
    const { member, group } = kickTarget;
    setKickSubmitting(true);
    setErrorByGroupId((prev) => ({ ...prev, [group.id]: "" }));
    try {
      const res = await fetch(
        `/api/admin/rooms/${roomId}/participants/${member.id}/kick`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason, deleteGroupContent }),
        },
      );
      const json = await res.json();
      if (!res.ok) {
        setErrorByGroupId((prev) => ({ ...prev, [group.id]: json.error ?? "강퇴에 실패했습니다" }));
        return;
      }
      setKickTarget(null);
      await onChanged();
    } catch {
      setErrorByGroupId((prev) => ({ ...prev, [group.id]: "네트워크 오류가 발생했습니다" }));
    } finally {
      setKickSubmitting(false);
    }
  }

  async function handleSaveSlotEdit(draft: QuestionDraft) {
    if (!editTarget) return;
    const { group, slot } = editTarget;
    setBusyGroupId(group.id);
    setErrorByGroupId((prev) => ({ ...prev, [group.id]: "" }));
    try {
      const res = await fetch(
        `/api/admin/rooms/${roomId}/groups/${group.id}/slot/${slot.id}/edit`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(draft),
        },
      );
      const json = await res.json();
      if (!res.ok) {
        setErrorByGroupId((prev) => ({ ...prev, [group.id]: json.error ?? "수정에 실패했습니다" }));
        return;
      }
      setEditTarget(null);
      await onChanged();
    } catch {
      setErrorByGroupId((prev) => ({ ...prev, [group.id]: "네트워크 오류가 발생했습니다" }));
    } finally {
      setBusyGroupId(null);
    }
  }

  async function handleDeleteGroup(group: GroupData) {
    if (group.members.length > 0) return;
    if (!confirm(`${group.name}을 삭제하시겠습니까?`)) return;
    setBusyGroupId(group.id);
    try {
      const res = await fetch(`/api/admin/rooms/${roomId}/groups/${group.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorByGroupId((prev) => ({ ...prev, [group.id]: json.error ?? "삭제에 실패했습니다" }));
        return;
      }
      await onChanged();
    } catch {
      setErrorByGroupId((prev) => ({ ...prev, [group.id]: "네트워크 오류가 발생했습니다" }));
    } finally {
      setBusyGroupId(null);
    }
  }

  const unconfirmedGroups = groups.filter((g) => g.status !== "CONFIRMED");
  // Submitted/confirmed counts drive both the bulk buttons' enabled
  // state and the "모두 승인됨" notice -- R: 최소 1명(1조) 이상 제출했을
  // 경우에만 일괄 승인 활성화, 1명(1조) 이상 확정된 경우에만 일괄 취소
  // 활성화. allConfirmed (server-computed: every POPULATED group is
  // CONFIRMED) is reused for the "모두 승인 완료" notice rather than
  // re-deriving it here, so it stays consistent with the same gate
  // "게임 시작" already uses.
  const submittedCount = groups.filter((g) => g.status === "SUBMITTED").length;
  const confirmedCount = groups.filter((g) => g.status === "CONFIRMED").length;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={submittedCount === 0 || bulkBusy !== null}
          onClick={() => handleBulkAction("confirm")}
          className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-50"
        >
          {bulkBusy === "confirm" ? "일괄 승인 중..." : "일괄 승인"}
        </button>
        <button
          type="button"
          disabled={confirmedCount === 0 || bulkBusy !== null}
          onClick={() => handleBulkAction("unconfirm")}
          className="rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-50"
        >
          {bulkBusy === "unconfirm" ? "일괄 취소 중..." : "일괄 취소"}
        </button>
      </div>
      {bulkError && <p className="text-sm text-red-600">{bulkError}</p>}
      {allConfirmed && (
        <p className="text-sm font-medium text-green-700">
          {hideGroupMechanics
            ? "모든 참가자의 문제가 승인되었습니다"
            : "모든 조의 문제가 승인되었습니다"}
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {groups.map((group) => {
          const busy = busyGroupId === group.id;
          const error = errorByGroupId[group.id];
          return (
            <div
              key={group.id}
              className="flex flex-col gap-2 rounded-lg border border-zinc-200 bg-white p-5"
            >
              <div className="flex items-center justify-between">
                <span className="text-lg font-medium text-zinc-900">{group.name}</span>
                <span
                  className={`rounded-full px-3 py-1 text-sm font-medium ${STATUS_BADGE_CLASS[group.status]}`}
                >
                  {STATUS_LABEL[group.status]}
                </span>
              </div>

              {!hideGroupMechanics && (
                <div className="flex items-center gap-2">
                  {revealedPinGroupId === group.id ? (
                    <>
                      <code className="rounded bg-zinc-100 px-2 py-0.5 text-lg font-semibold">
                        {group.pin}
                      </code>
                      <button
                        type="button"
                        onClick={() => setRevealedPinGroupId(null)}
                        className="text-sm text-zinc-500 underline transition-colors hover:text-zinc-700"
                      >
                        숨기기
                      </button>
                    </>
                  ) : (
                    <>
                      <code className="rounded bg-zinc-100 px-2 py-0.5 text-lg font-semibold tracking-widest text-zinc-400">
                        ••••
                      </code>
                      <button
                        type="button"
                        onClick={() => setRevealedPinGroupId(group.id)}
                        className="text-sm text-zinc-500 underline transition-colors hover:text-zinc-700"
                      >
                        PIN 확인
                      </button>
                    </>
                  )}
                </div>
              )}

              <div className="text-base text-zinc-500">
                {/* SOLO (hideGroupMechanics) always has exactly 1 member,
                    so "조원 1명 (1명 접속중)" is meaningless noise that
                    leaks the "조" concept into a mode with no teams at
                    all (R: 개인전에서는 조 개념/텍스트가 없어야 함) -- just
                    show that one participant's online status instead. */}
                {!hideGroupMechanics && (
                  <span>
                    조원 {group.members.length}명 (
                    {group.members.filter((m) => m.online).length}명 접속중)
                  </span>
                )}
                {group.members.length > 0 && (
                  <ul className="mt-1 flex flex-col gap-0.5">
                    {group.members.map((m) => (
                      <li key={m.id} className="flex items-center justify-between gap-2">
                        <span>
                          {m.nickname}
                          {hideGroupMechanics && (
                            <span
                              className={`ml-2 inline-block h-2 w-2 rounded-full ${
                                m.online ? "bg-green-500" : "bg-zinc-300"
                              }`}
                              aria-label={m.online ? "접속중" : "접속 끊김"}
                            />
                          )}
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          {!hideGroupMechanics && groups.length > 1 && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setMoveTarget({ member: m, fromGroup: group })}
                              className="text-xs text-zinc-400 underline hover:text-zinc-600 disabled:opacity-50"
                            >
                              이동
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setKickTarget({ member: m, group })}
                            className="text-xs text-red-500 underline hover:text-red-700 disabled:opacity-50"
                          >
                            강퇴
                          </button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <p className="text-base text-zinc-500">
                완성 {group.completeCount} / {group.totalSlots}
              </p>

              {group.status === "SUBMITTED" && (
                <ul className="flex flex-col gap-1">
                  {group.slots.map((s) => (
                    <li
                      key={s.id}
                      className="flex items-center justify-between gap-2 rounded-md bg-zinc-50 px-2 py-1 text-sm"
                    >
                      <span className="truncate text-zinc-700">
                        {s.slotIndex + 1}. {s.questionText || "(미작성)"}
                        {s.presenterEdited && (
                          <span className="ml-1 text-xs font-medium text-amber-600">
                            (진행자 수정됨)
                          </span>
                        )}
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setEditTarget({ group, slot: s })}
                        className="shrink-0 text-xs text-zinc-500 underline hover:text-zinc-700 disabled:opacity-50"
                      >
                        직접 수정
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              {group.slots.some((s) => s.lockedBy) && (
                <ul className="flex flex-col gap-0.5">
                  {group.slots
                    .filter((s) => s.lockedBy)
                    .map((s) => (
                      <li
                        key={s.id}
                        className="flex items-center justify-between gap-2 text-sm text-amber-600"
                      >
                        <span>
                          {s.slotIndex + 1}번: {s.lockedBy}님 편집 중
                        </span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleForceReleaseLock(group, s.id)}
                          className="text-xs text-amber-700 underline hover:text-amber-900 disabled:opacity-50"
                        >
                          강제 해제
                        </button>
                      </li>
                    ))}
                </ul>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                {group.status === "SUBMITTED" && (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setRejectTarget(group)}
                      className="rounded-md border border-red-300 px-3 py-1.5 text-sm text-red-600 transition-colors hover:bg-red-50 disabled:opacity-50"
                    >
                      반려
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => callGroupAction(group.id, "confirm")}
                      className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-50"
                    >
                      확정
                    </button>
                  </>
                )}
                {group.status === "CONFIRMED" && (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => callGroupAction(group.id, "unconfirm")}
                      className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-50"
                    >
                      확정 해제 후 수정
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setRejectTarget(group)}
                      className="rounded-md border border-red-300 px-3 py-1.5 text-sm text-red-600 transition-colors hover:bg-red-50 disabled:opacity-50"
                    >
                      확정 해제 후 반려
                    </button>
                  </>
                )}
                {/* Status-independent -- the server (groups/[groupId]/
                    route.ts DELETE) only ever checks member count and
                    run.status, never group.status, so a kick that leaves
                    a CONFIRMED-but-now-0-member group (e.g. the kick
                    route's own deleteGroupContent couldn't clean it up
                    because it wasn't the group's last member at the time)
                    must still be deletable here, not just DRAFTING ones
                    (R: 12/8 사건과 같은 모양의 고아 그룹도 즉시 수동으로
                    지울 수 있어야 한다). */}
                {group.members.length === 0 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDeleteGroup(group)}
                    className="rounded-md border border-red-300 px-3 py-1.5 text-sm text-red-600 transition-colors hover:bg-red-50 disabled:opacity-50"
                  >
                    {hideGroupMechanics ? "삭제" : "빈 조 삭제"}
                  </button>
                )}
              </div>

              {error && <p className="text-sm text-red-600">{error}</p>}
            </div>
          );
        })}
      </div>

      <div className="flex flex-col items-center gap-2 pt-4">
        <button
          type="button"
          disabled={startDisabled || startSubmitting}
          onClick={onStart}
          className="rounded-md bg-zinc-900 px-10 py-4 text-xl font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-50"
        >
          게임 시작
        </button>
        {insufficientGroups && (
          <p className="text-sm text-red-500">
            {hideGroupMechanics
              ? "참가자가 2명 이상이어야 게임을 시작할 수 있습니다"
              : "참가자가 있는 조가 2개 이상이어야 게임을 시작할 수 있습니다"}
          </p>
        )}
        {!allConfirmed && !insufficientGroups && unconfirmedGroups.length > 0 && (
          <p className="text-sm text-zinc-400">
            {hideGroupMechanics ? "아직 확정되지 않은 참가자: " : "아직 확정되지 않은 조: "}
            {unconfirmedGroups.map((g) => g.name).join(", ")}
          </p>
        )}
      </div>

      {rejectTarget && (
        <GroupRejectModal
          groupName={rejectTarget.name}
          submitting={busyGroupId === rejectTarget.id}
          onClose={() => setRejectTarget(null)}
          onConfirm={async (groupComment) => {
            await callGroupAction(rejectTarget.id, "reject", { groupComment });
            setRejectTarget(null);
          }}
          hideGroupMechanics={hideGroupMechanics}
        />
      )}

      {moveTarget && (
        <GroupMoveMemberModal
          memberNickname={moveTarget.member.nickname}
          fromGroup={moveTarget.fromGroup}
          otherGroups={groups.filter((g) => g.id !== moveTarget.fromGroup.id)}
          submitting={busyGroupId === moveTarget.fromGroup.id}
          onClose={() => setMoveTarget(null)}
          onConfirm={handleMoveMember}
        />
      )}

      {editTarget && (
        <GroupSlotEditModal
          slot={editTarget.slot}
          slotIndex={editTarget.slot.slotIndex}
          submitting={busyGroupId === editTarget.group.id}
          optionsCount={optionsCount}
          onClose={() => setEditTarget(null)}
          onSave={handleSaveSlotEdit}
        />
      )}

      {kickTarget && (
        <KickParticipantModal
          nickname={kickTarget.member.nickname}
          // Only offer to delete the group's authored content when this
          // member IS the group's sole remaining member -- a multi-member
          // group's content belongs to the group as a whole, not to any
          // one member being removed from it.
          showDeleteGroupContentOption={kickTarget.group.members.length === 1}
          submitting={kickSubmitting}
          onClose={() => setKickTarget(null)}
          onConfirm={handleKick}
        />
      )}
    </div>
  );
}
