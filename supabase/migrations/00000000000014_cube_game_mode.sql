-- MATH_GAME mode, third sub-game: 큐브 공간지각 (cube spatial reasoning).
-- Same architectural posture as 00000000000012's devils-plan sub-game:
-- quiz_runs.status is reinterpreted (LOBBY/QUESTION_OPEN/FINISHED only,
-- no run_questions rows ever created), and all round/lock/attempt state
-- lives independently in cube_* tables.
--
-- Key difference from devils-plan: a round here has exactly ONE correct
-- answer (an integer cube count), not a set of combinations to exhaust,
-- so a wrong guess never ends the round -- only a correct guess (or a
-- presenter force-skip) does. The correct answer is also never shown to
-- the presenter while the round is live (unlike devils-plan, which
-- always revealed every answer combo to the presenter) -- that secrecy
-- is why the count lives in its own zero-RLS table, cube_round_secrets,
-- separate from the public front/side/top views in cube_rounds.

alter table quizzes drop constraint quizzes_math_subgame_check;
alter table quizzes add constraint quizzes_math_subgame_check
  check (math_subgame in ('BASEBALL', 'DEVILS_PLAN', 'CUBE_SPATIAL'));

-- One row per run: presenter-chosen settings, not secret. cube_size is
-- fixed for the whole run (every round reuses it) -- unlike devils-plan
-- where nothing room-wide varies per round, here MAX/MIN is chosen per
-- round (see cube_rounds.mode below) while the cube's side length stays
-- constant, so it belongs here rather than on each round row.
create table cube_settings (
  run_id uuid primary key references quiz_runs(id) on delete cascade,
  cube_size int not null check (cube_size between 2 and 5),
  round_count int not null check (round_count between 1 and 10),
  time_limit_seconds int not null default 30 check (time_limit_seconds between 5 and 60),
  correct_points int not null check (correct_points > 0),
  wrong_points int not null check (wrong_points < 0),
  created_at timestamptz not null default now()
);

-- The three projections (front/side/top) ARE the puzzle participants
-- see from the start -- public content like devils_plan_rounds' terms,
-- so this gets a normal owner_select RLS posture. mode (MAX/MIN) is
-- also public: participants are told which count they're hunting for,
-- just never the number itself (that's cube_round_secrets).
create table cube_rounds (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references quiz_runs(id) on delete cascade,
  round_index int not null,
  mode text not null check (mode in ('MAX', 'MIN')),
  front_view jsonb not null,
  side_view jsonb not null,
  top_view jsonb not null,
  created_at timestamptz not null default now(),
  constraint cube_rounds_run_round_unique unique (run_id, round_index)
);

create index idx_cube_rounds_run_id on cube_rounds(run_id);

-- Server-only: the actual secret per round -- a single integer. Same
-- isolation rationale as devils_plan_round_answers, but even stricter in
-- spirit: unlike devils-plan, this must stay hidden from the presenter's
-- own screen too (R4, confirmed with the user), so no owner-facing
-- query path may ever select from this table -- only the service-role
-- client inside submit/force-next-round may read it.
create table cube_round_secrets (
  run_id uuid not null references quiz_runs(id) on delete cascade,
  round_index int not null,
  correct_answer int not null,
  primary key (run_id, round_index)
);

-- One row per run: the live round/lock-holder snapshot, same CAS
-- posture as devils_plan_game_state (status_version is the optimistic-
-- concurrency column).
create table cube_game_state (
  run_id uuid primary key references quiz_runs(id) on delete cascade,
  current_round_index int not null default 0,
  round_status text not null default 'OPEN'
    check (round_status in ('OPEN', 'CLAIMED', 'ROUND_FINISHED', 'GAME_FINISHED')),
  holder_participant_id uuid references participants(id) on delete set null,
  claimed_at timestamptz,
  claim_expires_at timestamptz,
  status_version bigint not null default 0,
  updated_at timestamptz not null default now()
);

-- The first-come-first-served attempt lock itself -- same unique(run_id)
-- "delete-expired-then-insert-on-conflict" trick as
-- devils_plan_attempt_locks, reinterpreted at run granularity since
-- there's exactly one contested resource per cube run: the current
-- round's answer slot.
create table cube_attempt_locks (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null unique references quiz_runs(id) on delete cascade,
  holder_participant_id uuid not null references participants(id) on delete cascade,
  round_index int not null,
  acquired_at timestamptz not null default now(),
  expires_at timestamptz not null,
  lock_version bigint not null default 1
);

-- Append-only shared history -- same posture as devils_plan_attempts:
-- not secret (a submitted number and its correct/wrong/timeout result
-- don't leak the answer any more than a wrong guess already would once
-- made public), so this gets a normal owner_select RLS posture.
create table cube_attempts (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references quiz_runs(id) on delete cascade,
  round_index int not null,
  participant_id uuid not null references participants(id) on delete cascade,
  submitted_value int not null,
  result text not null check (result in ('CORRECT', 'WRONG', 'TIMEOUT')),
  points_delta int not null,
  submitted_at timestamptz not null default now()
);

create index idx_cube_attempts_run_round on cube_attempts(run_id, round_index);
create index idx_cube_attempts_participant on cube_attempts(run_id, participant_id);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table cube_settings enable row level security;
alter table cube_rounds enable row level security;
alter table cube_round_secrets enable row level security;
alter table cube_game_state enable row level security;
alter table cube_attempt_locks enable row level security;
alter table cube_attempts enable row level security;

-- cube_round_secrets and cube_attempt_locks: RLS is enabled above but
-- ZERO policies are created for any role (see comments above each
-- table) -- deliberately no create policy statement for either, same
-- posture as devils_plan_round_answers/devils_plan_attempt_locks. RLS
-- enabled + no policies = every role (other than service_role, which
-- bypasses RLS) is denied all rows.

-- Not secret -- owner_all so the presenter's own RLS-scoped client can
-- insert this directly at room-creation time, same posture/precedent as
-- devils_plan_settings.
create policy "owner_all" on cube_settings for all
  using (exists (
    select 1 from quiz_runs qr join rooms r on r.id = qr.room_id
    where qr.id = cube_settings.run_id and r.owner_id = auth.uid()
  ))
  with check (exists (
    select 1 from quiz_runs qr join rooms r on r.id = qr.room_id
    where qr.id = cube_settings.run_id and r.owner_id = auth.uid()
  ));

create policy "owner_select" on cube_rounds for select
  using (exists (
    select 1 from quiz_runs qr join rooms r on r.id = qr.room_id
    where qr.id = cube_rounds.run_id and r.owner_id = auth.uid()
  ));

create policy "owner_select" on cube_game_state for select
  using (exists (
    select 1 from quiz_runs qr join rooms r on r.id = qr.room_id
    where qr.id = cube_game_state.run_id and r.owner_id = auth.uid()
  ));

create policy "owner_select" on cube_attempts for select
  using (exists (
    select 1 from quiz_runs qr join rooms r on r.id = qr.room_id
    where qr.id = cube_attempts.run_id and r.owner_id = auth.uid()
  ));

-- ---------------------------------------------------------------------------
-- Grants (table-level grant is a separate gate from RLS, same rationale
-- as 00000000000003_grants.sql)
-- ---------------------------------------------------------------------------

grant select, insert, update, delete on cube_settings to authenticated;
grant select on cube_rounds, cube_game_state, cube_attempts to authenticated;

grant select, insert, update, delete on
  cube_settings, cube_rounds, cube_round_secrets,
  cube_game_state, cube_attempt_locks, cube_attempts
to service_role;
