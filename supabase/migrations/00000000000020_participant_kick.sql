-- Presenter-initiated participant removal (강퇴), LOBBY-only (R: 진행자가
-- 참가자 강퇴 가능, 사유는 선택 입력). Soft-delete rather than a hard
-- DELETE -- a removed participant's own screen can show the reason, and
-- the removal is reversible by direct DB edit if the presenter mis-clicks.
-- Hard-deleting would also have been safe at this LOBBY-only stage (no
-- answers/attempts rows can exist yet), but soft-delete additionally lets
-- removed_at-filtered queries keep a single, easy-to-grep invariant
-- ("every participants read in this codebase must filter removed_at is
-- null") rather than relying on the row's mere absence.
alter table participants add column removed_at timestamptz;
alter table participants add column removed_reason text;

-- Replaces the plain (run_id, nickname) unique constraint with a partial
-- unique index scoped to non-removed rows, so a removed participant's old
-- nickname becomes reusable by a genuinely new joiner without needing to
-- touch their row at all. Postgres still raises the same 23505 on a
-- collision against a non-removed row, so joinRoomAction's existing
-- error-code check needs no change.
alter table participants drop constraint participants_run_nickname_unique;
create unique index participants_run_nickname_unique
  on participants(run_id, nickname) where removed_at is null;
