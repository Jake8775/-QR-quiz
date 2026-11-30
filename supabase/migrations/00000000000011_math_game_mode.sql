-- MATH_GAME mode, baseball sub-game only (cube/arithmetic deferred to a
-- later migration). quiz_runs.status machine is untouched: LOBBY stays
-- LOBBY, QUESTION_OPEN is reinterpreted as "game in progress" with zero
-- run_questions rows ever created for this mode, FINISHED stays
-- FINISHED. REVEALED/LEADERBOARD are never used by this mode. All turn/
-- round/guess state lives independently in baseball_* tables -- same
-- "independent lifecycle alongside an untouched run machine" pattern as
-- groups.status from group mode.

alter table quizzes drop constraint quizzes_mode_allowed;
alter table quizzes add constraint quizzes_mode_allowed
  check (mode in ('NORMAL', 'GROUP', 'TEAM', 'SOLO', 'MATH_GAME'));

-- Seat order for round-robin turns. Assigned once at game start (see
-- startBaseballRun), by join order -- not used by any other mode, same
-- additive-column precedent as participants.group_id/pin_attempt_count
-- from group mode.
alter table participants add column seat_number int;
create unique index idx_participants_run_seat
  on participants(run_id, seat_number) where seat_number is not null;

-- One row per MATH_GAME run: presenter-chosen settings, not secret.
create table baseball_settings (
  run_id uuid primary key references quiz_runs(id) on delete cascade,
  digit_count int not null check (digit_count between 2 and 5),
  round_count int not null check (round_count between 1 and 10),
  time_limit_seconds int not null default 10 check (time_limit_seconds between 5 and 60),
  created_at timestamptz not null default now()
);

-- Server-only: the actual secret per round. Same isolation rationale as
-- question_answer_keys/run_answer_keys -- zero RLS policies for any
-- role, including the owning presenter's own session, so no
-- participant-or-presenter-facing query can ever leak a future round's
-- answer. Digit-count length and all-distinct-digits are validated by
-- the zod schema in the room-creation action, not by a SQL CHECK, since
-- distinctness isn't expressible as a simple column check.
create table baseball_round_answers (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references quiz_runs(id) on delete cascade,
  round_index int not null,
  answer text not null check (answer ~ '^[0-9]+$'),
  constraint baseball_round_answers_run_round_unique unique (run_id, round_index)
);

create index idx_baseball_round_answers_run_id on baseball_round_answers(run_id);

-- One row per run: the live turn/round pointer. status_version is the
-- optimistic-concurrency column (same CAS pattern as groups.status_version)
-- that makes "exactly one of several concurrent claim-turn/guess/lazy-
-- timeout-resolve requests wins" hold under a race.
create table baseball_game_state (
  run_id uuid primary key references quiz_runs(id) on delete cascade,
  current_round_index int not null default 0,
  round_status text not null default 'WAITING_TURN',
  current_turn_participant_id uuid references participants(id) on delete set null,
  turn_claimed_at timestamptz,
  turn_expires_at timestamptz,
  status_version bigint not null default 0,
  updated_at timestamptz not null default now(),
  constraint baseball_game_state_round_status_allowed
    check (round_status in ('WAITING_TURN', 'TURN_ACTIVE', 'ROUND_FINISHED', 'GAME_FINISHED'))
);

-- Append-only guess/timeout history -- the shared "히스토리 테이블" both
-- the presenter and every participant see. Not secret (S/B/O counts
-- don't reveal the full answer any more than a NORMAL-mode is_correct
-- flag does), so this gets a normal owner_select-style RLS posture, same
-- as `answers`.
create table baseball_guesses (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references quiz_runs(id) on delete cascade,
  round_index int not null,
  participant_id uuid not null references participants(id) on delete cascade,
  guess text,
  strikes int not null default 0,
  balls int not null default 0,
  outs int not null default 0,
  is_timeout boolean not null default false,
  submitted_at timestamptz not null default now()
);

create index idx_baseball_guesses_run_round on baseball_guesses(run_id, round_index);

-- One row per round once it's decided -- durable tally source for the
-- final "라운드 승리 횟수 최다 = 우승자" computation. winner can be null
-- only when the presenter force-skips a stuck round.
create table baseball_round_results (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references quiz_runs(id) on delete cascade,
  round_index int not null,
  winner_participant_id uuid references participants(id) on delete set null,
  finished_at timestamptz not null default now(),
  constraint baseball_round_results_run_round_unique unique (run_id, round_index)
);

create index idx_baseball_round_results_run_id on baseball_round_results(run_id);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table baseball_settings enable row level security;
alter table baseball_round_answers enable row level security;
alter table baseball_game_state enable row level security;
alter table baseball_guesses enable row level security;
alter table baseball_round_results enable row level security;

-- Not secret -- owner_all so the presenter's own RLS-scoped client can
-- insert this directly at room-creation time, same posture/precedent as
-- group_mode_settings/solo_mode_settings.
create policy "owner_all" on baseball_settings for all
  using (exists (
    select 1 from quiz_runs qr join rooms r on r.id = qr.room_id
    where qr.id = baseball_settings.run_id and r.owner_id = auth.uid()
  ))
  with check (exists (
    select 1 from quiz_runs qr join rooms r on r.id = qr.room_id
    where qr.id = baseball_settings.run_id and r.owner_id = auth.uid()
  ));

-- baseball_round_answers: ZERO policies for any role (see comment above
-- the table) -- deliberately no create policy statement here at all.

create policy "owner_select" on baseball_game_state for select
  using (exists (
    select 1 from quiz_runs qr join rooms r on r.id = qr.room_id
    where qr.id = baseball_game_state.run_id and r.owner_id = auth.uid()
  ));

create policy "owner_select" on baseball_guesses for select
  using (exists (
    select 1 from quiz_runs qr join rooms r on r.id = qr.room_id
    where qr.id = baseball_guesses.run_id and r.owner_id = auth.uid()
  ));

create policy "owner_select" on baseball_round_results for select
  using (exists (
    select 1 from quiz_runs qr join rooms r on r.id = qr.room_id
    where qr.id = baseball_round_results.run_id and r.owner_id = auth.uid()
  ));

-- ---------------------------------------------------------------------------
-- Grants (table-level grant is a separate gate from RLS, same rationale
-- as 00000000000003_grants.sql)
-- ---------------------------------------------------------------------------

grant select, insert, update, delete on baseball_settings to authenticated;
grant select on baseball_game_state, baseball_guesses, baseball_round_results to authenticated;

grant select, insert, update, delete on
  baseball_settings, baseball_round_answers, baseball_game_state,
  baseball_guesses, baseball_round_results
to service_role;
