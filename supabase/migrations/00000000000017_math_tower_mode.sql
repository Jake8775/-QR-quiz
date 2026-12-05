-- MATH_GAME mode, fourth sub-game: 수식의탑 (math tower). Shares devils-
-- plan's "exhaust a pool of answer combinations" puzzle shape and
-- operator-precedence evaluation, but differs in two independent axes
-- docs/brain-game-rules.md didn't previously need to distinguish:
--
-- 1. Turn model: NO lock at all (a third turn model beyond claim-lock
--    and seat-rotation) -- every participant may submit the instant the
--    round is OPEN, with no "정답시도?" claim step and no attempt-lock
--    table. round_status is therefore just OPEN/ROUND_FINISHED/
--    GAME_FINISHED (no CLAIMED), and there is no holder_participant_id/
--    claimed_at/claim_expires_at anywhere in this schema.
-- 2. Progress model: an answer combo is NOT a one-time-consumed seat
--    (unlike devils_plan_round_answers' consumed_at). Multiple
--    participants (or, in team mode, multiple teams) may each
--    independently solve the SAME combo and each be credited for it --
--    see math_tower_answer_progress below, which is the table that
--    actually resolves "did this participant/team already get credit
--    for this combo" via two partial unique indexes instead of a
--    single consumed_at column.

alter table quizzes drop constraint quizzes_math_subgame_check;
alter table quizzes add constraint quizzes_math_subgame_check
  check (math_subgame in ('BASEBALL', 'DEVILS_PLAN', 'CUBE_SPATIAL', 'MATH_TOWER'));

-- One row per run: presenter-chosen settings. correct_points/wrong_points
-- are the BASE values fed into the speed-scaled linear-decay formula
-- (src/lib/mathTowerGame/scoring.ts) -- correct_points is the 100% (0.5s
-- or sooner) value, and the 50% floor at the deadline is
-- round(correct_points * 0.5), computed by the caller rather than
-- stored. answer_visible_to_presenter mirrors cube/devils-plan's own
-- toggle (00000000000015) -- here it gates whether the full round's
-- answer-combo list is shown to the presenter mid-round instead of only
-- once ROUND_FINISHED.
create table math_tower_settings (
  run_id uuid primary key references quiz_runs(id) on delete cascade,
  round_count int not null check (round_count between 1 and 10),
  time_limit_seconds int not null default 30 check (time_limit_seconds between 5 and 120),
  correct_points int not null check (correct_points > 0),
  wrong_points int not null check (wrong_points < 0),
  answer_visible_to_presenter boolean not null default true,
  created_at timestamptz not null default now()
);

-- The block pool + target number ARE the puzzle participants see from
-- the start -- public content like devils_plan_rounds' terms, so this
-- gets a normal owner_select RLS posture. layer_count varies per round
-- (unlike devils-plan's fixed 3-cell/9-block shape) -- the presenter
-- picks it per round in the setup wizard, within [2,7] (benchmark-
-- confirmed ceiling, see docs/brain-game-rules.md). blocks must number
-- at least 2x layer_count (R: 후보블록 개수는 반드시 목표층수의 2배 이상).
create table math_tower_rounds (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references quiz_runs(id) on delete cascade,
  round_index int not null,
  layer_count int not null check (layer_count between 2 and 7),
  blocks jsonb not null,
  target_number int not null,
  created_at timestamptz not null default now(),
  constraint math_tower_rounds_run_round_unique unique (run_id, round_index),
  constraint math_tower_rounds_blocks_min_count
    check (jsonb_array_length(blocks) >= 2 * layer_count)
);

create index idx_math_tower_rounds_run_id on math_tower_rounds(run_id);

-- Server-only: the actual secret answer combinations per round -- same
-- isolation rationale as devils_plan_round_answers (zero RLS policies
-- for any role, including the owning presenter's own session). Unlike
-- devils_plan_round_answers, this table carries NO consumed_at/
-- consumed_by_participant_id -- it only defines WHICH combos exist.
-- "Who has been credited for which combo" is entirely the
-- responsibility of math_tower_answer_progress below (R: 정답조합은
-- 소진되지 않고 참가자/팀별로 독립적으로 맞힐 수 있어야 한다).
create table math_tower_round_answers (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references quiz_runs(id) on delete cascade,
  round_index int not null,
  display_expression text not null,
  block_index_options jsonb not null,
  constraint math_tower_round_answers_unique unique (run_id, round_index, display_expression)
);

create index idx_math_tower_round_answers_run_round
  on math_tower_round_answers(run_id, round_index);

-- One row per run: the live round state. round_status has only 3
-- values (no CLAIMED -- there is no lock to hold). round_opened_at is
-- the ONE shared deadline origin every participant/presenter computes
-- their countdown from (R: 제한시간 시작 기준은 라운드가 참가자에게
-- 공개되는 순간) -- re-stamped every time advanceRound opens a new
-- round, and once more when the game actually starts (see
-- startMathTowerRun) so a room that sat in the lobby a long time
-- doesn't open round 1 with an already-expired deadline.
create table math_tower_game_state (
  run_id uuid primary key references quiz_runs(id) on delete cascade,
  current_round_index int not null default 0,
  round_status text not null default 'OPEN'
    check (round_status in ('OPEN', 'ROUND_FINISHED', 'GAME_FINISHED')),
  round_opened_at timestamptz not null default now(),
  status_version bigint not null default 0,
  updated_at timestamptz not null default now()
);

-- Participant- or team-scoped independent progress tracking -- this is
-- the table that replaces devils-plan's single consumed_at column.
-- group_id is null for individual-mode participants and set for
-- team-mode ones (mirrors participants.group_id's own nullability).
-- participant_id always records who actually clicked submit (kept even
-- in team mode, for the attempts history / audit trail), but which
-- axis is used for crediting/dedup is participant_id (individual mode)
-- vs group_id (team mode) -- see the two partial unique indexes below.
--
-- Individual mode: idx_math_tower_progress_unique_individual enforces
-- "this participant may only be credited once per combo" -- a second
-- identical submission by the SAME participant hits 23505 and is
-- treated as a no-op "already solved" response (no point change either
-- way), while a DIFFERENT participant submitting the same combo always
-- succeeds (R: 다른 참가자가 같은 조합을 독립적으로 맞히면 그 사람도
-- 인정받는다).
--
-- Team mode: idx_math_tower_progress_unique_team enforces "this TEAM
-- may only be credited once per combo" -- once anyone on a team solves
-- a combo, any other member of the SAME team submitting it again hits
-- 23505 (treated the same no-op way), but a member of a DIFFERENT team
-- submitting it still succeeds independently (R: 같은팀원이 맞춘 정답이
-- 공유되고, 팀전에서는 개인의 점수가 따로 없어야 해-- 내가 맞추면 팀이
-- 맞췄다고 인정하는거다).
--
-- A plain UNIQUE constraint can't express this (NULL group_id values
-- are never considered equal to each other under standard SQL
-- semantics, so a single unique(answer_id, participant_id, group_id)
-- would fail to dedupe individual-mode submissions correctly) -- hence
-- two separate partial indexes, each scoped to exactly one mode by its
-- WHERE clause.
create table math_tower_answer_progress (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references quiz_runs(id) on delete cascade,
  round_index int not null,
  answer_id uuid not null references math_tower_round_answers(id) on delete cascade,
  participant_id uuid not null references participants(id) on delete cascade,
  group_id uuid references groups(id) on delete set null,
  points_awarded int not null,
  solved_at timestamptz not null default now()
);

create unique index idx_math_tower_progress_unique_individual
  on math_tower_answer_progress(answer_id, participant_id)
  where group_id is null;
create unique index idx_math_tower_progress_unique_team
  on math_tower_answer_progress(answer_id, group_id)
  where group_id is not null;

create index idx_math_tower_answer_progress_run_round
  on math_tower_answer_progress(run_id, round_index);
-- Individual-mode progress lookups ("how many have I solved").
create index idx_math_tower_answer_progress_participant
  on math_tower_answer_progress(run_id, round_index, participant_id);
-- Team-mode progress lookups ("how many has my team solved").
create index idx_math_tower_answer_progress_group
  on math_tower_answer_progress(run_id, round_index, group_id) where group_id is not null;

-- Append-only shared history -- not secret (a submitted expression and
-- its correct/wrong result don't leak any answer combo that hasn't
-- already been attempted), same posture as devils_plan_attempts. No
-- TIMEOUT result exists here (unlike baseball/cube/devils-plan) --
-- nobody "holds" a turn in this game, so there is no individual to
-- dock a timeout penalty against; a round-wide expiry just ends the
-- round (see resolveExpiredRound). group_id is null in individual mode
-- and set in team mode -- team-mode scoring aggregates points_delta
-- directly by group_id (see teamTotals.ts) instead of averaging
-- per-member totals the way the other 3 brain games' team modes do (R:
-- 팀전에서는 개인의 점수가 따로 없어야 해).
create table math_tower_attempts (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references quiz_runs(id) on delete cascade,
  round_index int not null,
  participant_id uuid not null references participants(id) on delete cascade,
  group_id uuid references groups(id) on delete set null,
  block_indices jsonb not null,
  display_expression text not null,
  result text not null check (result in ('CORRECT', 'WRONG')),
  points_delta int not null,
  submitted_at timestamptz not null default now()
);

create index idx_math_tower_attempts_run_round on math_tower_attempts(run_id, round_index);
create index idx_math_tower_attempts_participant on math_tower_attempts(run_id, participant_id);
create index idx_math_tower_attempts_group
  on math_tower_attempts(run_id, round_index, group_id) where group_id is not null;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table math_tower_settings enable row level security;
alter table math_tower_rounds enable row level security;
alter table math_tower_round_answers enable row level security;
alter table math_tower_game_state enable row level security;
alter table math_tower_answer_progress enable row level security;
alter table math_tower_attempts enable row level security;

-- math_tower_round_answers and math_tower_answer_progress: RLS is
-- enabled above but ZERO policies are created for any role -- same
-- posture as devils_plan_round_answers/devils_plan_attempt_locks.
-- math_tower_answer_progress specifically must never be readable
-- directly by a participant's own session (it would let one
-- participant see exactly which combos another has solved) -- every
-- client-facing read goes through aggregated server-side queries
-- (src/lib/mathTowerGame/progress.ts) via the service-role client.

create policy "owner_all" on math_tower_settings for all
  using (exists (
    select 1 from quiz_runs qr join rooms r on r.id = qr.room_id
    where qr.id = math_tower_settings.run_id and r.owner_id = auth.uid()
  ))
  with check (exists (
    select 1 from quiz_runs qr join rooms r on r.id = qr.room_id
    where qr.id = math_tower_settings.run_id and r.owner_id = auth.uid()
  ));

create policy "owner_select" on math_tower_rounds for select
  using (exists (
    select 1 from quiz_runs qr join rooms r on r.id = qr.room_id
    where qr.id = math_tower_rounds.run_id and r.owner_id = auth.uid()
  ));

create policy "owner_select" on math_tower_game_state for select
  using (exists (
    select 1 from quiz_runs qr join rooms r on r.id = qr.room_id
    where qr.id = math_tower_game_state.run_id and r.owner_id = auth.uid()
  ));

create policy "owner_select" on math_tower_attempts for select
  using (exists (
    select 1 from quiz_runs qr join rooms r on r.id = qr.room_id
    where qr.id = math_tower_attempts.run_id and r.owner_id = auth.uid()
  ));

-- ---------------------------------------------------------------------------
-- Grants (table-level grant is a separate gate from RLS, same rationale
-- as 00000000000003_grants.sql)
-- ---------------------------------------------------------------------------

grant select, insert, update, delete on math_tower_settings to authenticated;
grant select on math_tower_rounds, math_tower_game_state, math_tower_attempts to authenticated;

grant select, insert, update, delete on
  math_tower_settings, math_tower_rounds, math_tower_round_answers,
  math_tower_game_state, math_tower_answer_progress, math_tower_attempts
to service_role;
