-- MATH_GAME mode, second sub-game: 사칙연산 데블스플랜 (devils plan
-- arithmetic). Same architectural posture as 00000000000011's baseball
-- sub-game: quiz_runs.status is reinterpreted (LOBBY/QUESTION_OPEN/
-- FINISHED only, no run_questions ever created), and all turn/round
-- state lives independently in devils_plan_* tables.
--
-- quizzes.mode had only ever needed to distinguish NORMAL/GROUP/TEAM/
-- SOLO/MATH_GAME -- now that MATH_GAME has two sub-games, add
-- math_subgame to disambiguate which one a given MATH_GAME quiz is.
-- Existing MATH_GAME rows (all baseball, from 00000000000011) backfill
-- to 'BASEBALL'.

alter table quizzes add column math_subgame text
  check (math_subgame in ('BASEBALL', 'DEVILS_PLAN'));
update quizzes set math_subgame = 'BASEBALL' where mode = 'MATH_GAME';

-- One row per run: presenter-chosen settings, not secret. Unlike
-- baseball_settings, points are fixed (not time-based -- independent
-- of src/lib/scoring.ts), so both signs are constrained at the column
-- level to keep "correct always adds, wrong always subtracts" obvious
-- at the schema layer.
create table devils_plan_settings (
  run_id uuid primary key references quiz_runs(id) on delete cascade,
  round_count int not null check (round_count between 1 and 10),
  time_limit_seconds int not null default 20 check (time_limit_seconds between 5 and 60),
  correct_points int not null check (correct_points > 0),
  wrong_points int not null check (wrong_points < 0),
  created_at timestamptz not null default now()
);

-- The 9 terms + target number ARE the puzzle participants see from the
-- start -- unlike baseball's secret number, this is public content, so
-- (unlike question_answer_keys/baseball_round_answers) it gets a normal
-- owner_select RLS posture rather than zero policies.
create table devils_plan_rounds (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references quiz_runs(id) on delete cascade,
  round_index int not null,
  terms jsonb not null,
  target_number int not null,
  created_at timestamptz not null default now(),
  constraint devils_plan_rounds_run_round_unique unique (run_id, round_index),
  constraint devils_plan_rounds_terms_len check (jsonb_array_length(terms) = 9)
);

create index idx_devils_plan_rounds_run_id on devils_plan_rounds(run_id);

-- Server-only: the actual secret per round -- which 3-cell combinations
-- are correct. Same isolation rationale as question_answer_keys/
-- baseball_round_answers -- zero RLS policies for any role, including
-- the owning presenter's own session. One row per distinct expression
-- (display_expression is the de-duplication key from generateRound.ts);
-- consumed_at/consumed_by_participant_id track which combo has already
-- been found -- consumption is a CAS update (`WHERE consumed_at IS
-- NULL`), not a delete, so the history stays auditable.
create table devils_plan_round_answers (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references quiz_runs(id) on delete cascade,
  round_index int not null,
  display_expression text not null,
  cell_index_options jsonb not null,
  consumed_at timestamptz,
  consumed_by_participant_id uuid references participants(id) on delete set null,
  constraint devils_plan_round_answers_unique unique (run_id, round_index, display_expression)
);

create index idx_devils_plan_round_answers_run_round
  on devils_plan_round_answers(run_id, round_index);
create index idx_devils_plan_round_answers_unconsumed
  on devils_plan_round_answers(run_id, round_index) where consumed_at is null;

-- One row per run: the live round/lock-holder snapshot. status_version
-- is the optimistic-concurrency column (same CAS pattern as
-- groups.status_version / baseball_game_state.status_version).
create table devils_plan_game_state (
  run_id uuid primary key references quiz_runs(id) on delete cascade,
  current_round_index int not null default 0,
  round_status text not null default 'OPEN',
  holder_participant_id uuid references participants(id) on delete set null,
  claimed_at timestamptz,
  claim_expires_at timestamptz,
  status_version bigint not null default 0,
  updated_at timestamptz not null default now(),
  constraint devils_plan_game_state_round_status_allowed
    check (round_status in ('OPEN', 'CLAIMED', 'ROUND_FINISHED', 'GAME_FINISHED'))
);

-- The first-come-first-served attempt lock itself. unique(run_id) --
-- at most one participant may hold the attempt right for a run at any
-- moment -- is what makes "delete-expired-then-insert-on-conflict"
-- (same pattern as group_question_locks' unique(slot_id), reinterpreted
-- at run granularity instead of per-slot since there's exactly one
-- contested resource per devils-plan run: the single shared grid).
-- Kept separate from devils_plan_game_state because that table's CAS
-- update can't double as "delete the row to release the lock".
create table devils_plan_attempt_locks (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null unique references quiz_runs(id) on delete cascade,
  holder_participant_id uuid not null references participants(id) on delete cascade,
  round_index int not null,
  acquired_at timestamptz not null default now(),
  expires_at timestamptz not null,
  lock_version bigint not null default 1
);

-- Append-only shared history -- same posture as baseball_guesses: not
-- secret (a submitted expression and its correct/wrong/timeout result
-- don't leak any answer combo that hasn't already been attempted).
create table devils_plan_attempts (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references quiz_runs(id) on delete cascade,
  round_index int not null,
  participant_id uuid not null references participants(id) on delete cascade,
  cell_indices jsonb not null,
  display_expression text not null,
  result text not null,
  points_delta int not null,
  submitted_at timestamptz not null default now(),
  constraint devils_plan_attempts_result_allowed
    check (result in ('CORRECT', 'WRONG', 'TIMEOUT'))
);

create index idx_devils_plan_attempts_run_round on devils_plan_attempts(run_id, round_index);
create index idx_devils_plan_attempts_participant on devils_plan_attempts(run_id, participant_id);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table devils_plan_settings enable row level security;
alter table devils_plan_rounds enable row level security;
alter table devils_plan_round_answers enable row level security;
alter table devils_plan_game_state enable row level security;
alter table devils_plan_attempt_locks enable row level security;
alter table devils_plan_attempts enable row level security;

-- Not secret -- owner_all so the presenter's own RLS-scoped client can
-- insert this directly at room-creation time, same posture/precedent as
-- group_mode_settings/solo_mode_settings/baseball_settings.
create policy "owner_all" on devils_plan_settings for all
  using (exists (
    select 1 from quiz_runs qr join rooms r on r.id = qr.room_id
    where qr.id = devils_plan_settings.run_id and r.owner_id = auth.uid()
  ))
  with check (exists (
    select 1 from quiz_runs qr join rooms r on r.id = qr.room_id
    where qr.id = devils_plan_settings.run_id and r.owner_id = auth.uid()
  ));

create policy "owner_select" on devils_plan_rounds for select
  using (exists (
    select 1 from quiz_runs qr join rooms r on r.id = qr.room_id
    where qr.id = devils_plan_rounds.run_id and r.owner_id = auth.uid()
  ));

-- devils_plan_round_answers: ZERO policies for any role (see comment
-- above the table) -- deliberately no create policy statement here.

create policy "owner_select" on devils_plan_game_state for select
  using (exists (
    select 1 from quiz_runs qr join rooms r on r.id = qr.room_id
    where qr.id = devils_plan_game_state.run_id and r.owner_id = auth.uid()
  ));

-- devils_plan_attempt_locks: ZERO policies -- same posture as
-- group_question_locks/baseball_* locks, lock state is only ever read
-- or written by the service-role client inside claim/submit routes.

create policy "owner_select" on devils_plan_attempts for select
  using (exists (
    select 1 from quiz_runs qr join rooms r on r.id = qr.room_id
    where qr.id = devils_plan_attempts.run_id and r.owner_id = auth.uid()
  ));

-- ---------------------------------------------------------------------------
-- Grants (table-level grant is a separate gate from RLS, same rationale
-- as 00000000000003_grants.sql)
-- ---------------------------------------------------------------------------

grant select, insert, update, delete on devils_plan_settings to authenticated;
grant select on devils_plan_rounds, devils_plan_game_state, devils_plan_attempts to authenticated;

grant select, insert, update, delete on
  devils_plan_settings, devils_plan_rounds, devils_plan_round_answers,
  devils_plan_game_state, devils_plan_attempt_locks, devils_plan_attempts
to service_role;
