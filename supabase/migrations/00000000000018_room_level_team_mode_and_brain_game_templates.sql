-- Room reuse, phase 1: lets the SAME quiz content be used to create
-- either an individual-mode or a team-mode room, chosen fresh every
-- time "방 만들기" is clicked, instead of being locked in forever at
-- quiz-creation time (quizzes.mode='TEAM' / math_game_team_mode).
--
-- Design: team-ness becomes a per-ROOM (per-run) property instead of a
-- per-quiz one. quiz_runs.team_mode is the new single source of truth
-- every mode (presenter-authored NORMAL/TEAM, and all 4 MATH_GAME
-- sub-games) reads going forward. quizzes.mode / math_game_team_mode
-- are NOT removed or altered here -- they keep their existing values
-- and are reinterpreted in application code as "what this content was
-- first created as" (a historical default), never as the live
-- team-ness of any particular room. This keeps every existing row
-- meaningful with zero backfill risk.
--
-- The presenter-authored modes (NORMAL/TEAM) already have a
-- content/run split (questions -> run_questions, via
-- loadQuizSnapshotData/writeRunSnapshot in room-creation.ts) that makes
-- re-running the same quiz under a different team_mode trivial -- no
-- schema change needed there beyond the new column.
--
-- The 4 MATH_GAME sub-games do NOT have that split today -- their round
-- content AND their settings (round count, time limit, points, etc)
-- are written directly keyed by run_id at room-creation time, with no
-- durable quiz-level copy. Rather than ALTERing those existing
-- run_id-keyed tables to key by quiz_id instead (which would need a
-- backfill and touch every in-progress game's read path), this
-- migration adds a parallel set of "template" tables keyed by quiz_id
-- -- both settings AND round content -- populated ADDITIONALLY
-- alongside the existing run_id tables whenever a room is first created
-- from fresh content, and read FROM when a presenter reuses an existing
-- quiz to create another room (so round_count/time_limit_seconds/
-- correct_points/wrong_points/etc don't need to be re-entered on every
-- reuse, only 개인전/팀전 does). The existing run_id tables, and every
-- route that reads them (submit/status/state/claim/advanceRound across
-- all 4 games), are completely untouched by this migration -- a game in
-- progress never queries a template table.
--
-- Each content template table mirrors its run_id sibling's column
-- shape minus any run-scoped PROGRESS state:
-- - devils_plan_round_answer_templates deliberately has NO
--   consumed_at/consumed_by_participant_id (unlike
--   devils_plan_round_answers) -- that's per-run consumption state, not
--   content, so there is nothing to carry into a template.
-- - baseball_round_templates stores a "manual"/"random" mode flag
--   instead of always storing digits -- a "random" round's actual
--   answer is re-rolled fresh every time a room is created from this
--   template (including the very first time), matching
--   baseball_round_answers' existing "presenter never sees a random
--   answer" guarantee; only "manual" rounds carry a real answer value.
-- Settings template tables are a near-verbatim copy of their run_id
-- sibling (same columns, same CHECK constraints), just primary-keyed by
-- quiz_id instead of run_id -- settings are not secret, so all 4 get a
-- normal owner_all RLS posture like their run_id siblings.

-- ---------------------------------------------------------------------------
-- 1. Room-level team mode
-- ---------------------------------------------------------------------------

alter table quiz_runs add column team_mode boolean not null default false;

-- ---------------------------------------------------------------------------
-- 2. Baseball templates
-- ---------------------------------------------------------------------------

create table baseball_settings_templates (
  quiz_id uuid primary key references quizzes(id) on delete cascade,
  digit_count int not null check (digit_count between 2 and 5),
  round_count int not null check (round_count between 1 and 10),
  time_limit_seconds int not null default 10 check (time_limit_seconds between 5 and 60)
);

-- Public-ish content (same posture as baseball_round_answers would be
-- if it weren't secret) -- EXCEPT a "manual" row's answer is exactly as
-- secret as baseball_round_answers.answer already is, so this table
-- gets the same zero-RLS treatment: no policy for any role, including
-- the owning presenter's own session. A "random" row's answer is
-- always null (the whole point of "random" is nobody, including the
-- presenter, ever sees it) -- re-rolled at every room-creation instead.
create table baseball_round_templates (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references quizzes(id) on delete cascade,
  round_index int not null,
  mode text not null check (mode in ('manual', 'random')),
  answer text check (answer is null or answer ~ '^[0-9]+$'),
  constraint baseball_round_templates_quiz_round_unique unique (quiz_id, round_index),
  constraint baseball_round_templates_manual_has_answer
    check (mode = 'random' or answer is not null)
);

create index idx_baseball_round_templates_quiz_id on baseball_round_templates(quiz_id);

-- ---------------------------------------------------------------------------
-- 3. Cube templates
-- ---------------------------------------------------------------------------

create table cube_settings_templates (
  quiz_id uuid primary key references quizzes(id) on delete cascade,
  cube_size int not null check (cube_size between 2 and 5),
  round_count int not null check (round_count between 1 and 10),
  time_limit_seconds int not null default 30 check (time_limit_seconds between 5 and 60),
  correct_points int not null check (correct_points > 0),
  wrong_points int not null check (wrong_points < 0),
  answer_visible_to_presenter boolean not null default true
);

-- Public content mirror of cube_rounds -- owner_select RLS.
create table cube_round_templates (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references quizzes(id) on delete cascade,
  round_index int not null,
  mode text not null check (mode in ('MAX', 'MIN')),
  front_view jsonb not null,
  side_view jsonb not null,
  top_view jsonb not null,
  constraint cube_round_templates_quiz_round_unique unique (quiz_id, round_index)
);

create index idx_cube_round_templates_quiz_id on cube_round_templates(quiz_id);

-- Secret mirror of cube_round_secrets -- zero RLS, same isolation as
-- the original (never shown to the presenter either).
create table cube_round_secret_templates (
  quiz_id uuid not null references quizzes(id) on delete cascade,
  round_index int not null,
  correct_answer int not null,
  primary key (quiz_id, round_index)
);

-- ---------------------------------------------------------------------------
-- 4. Devils-plan (수식완성) templates
-- ---------------------------------------------------------------------------

create table devils_plan_settings_templates (
  quiz_id uuid primary key references quizzes(id) on delete cascade,
  round_count int not null check (round_count between 1 and 10),
  time_limit_seconds int not null default 20 check (time_limit_seconds between 5 and 60),
  correct_points int not null check (correct_points > 0),
  wrong_points int not null check (wrong_points < 0),
  answer_visible_to_presenter boolean not null default true
);

-- Public content mirror of devils_plan_rounds -- owner_select RLS.
create table devils_plan_round_templates (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references quizzes(id) on delete cascade,
  round_index int not null,
  terms jsonb not null,
  target_number int not null,
  constraint devils_plan_round_templates_quiz_round_unique unique (quiz_id, round_index),
  constraint devils_plan_round_templates_terms_len check (jsonb_array_length(terms) = 9)
);

create index idx_devils_plan_round_templates_quiz_id on devils_plan_round_templates(quiz_id);

-- Secret mirror of devils_plan_round_answers -- zero RLS. Deliberately
-- has NO consumed_at/consumed_by_participant_id column: that's
-- per-run progress state, not content, and a template is reused across
-- many separate runs -- each run's own devils_plan_round_answers rows
-- (copied from this template at room-creation time) track consumption
-- independently, exactly as they do today.
create table devils_plan_round_answer_templates (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references quizzes(id) on delete cascade,
  round_index int not null,
  display_expression text not null,
  cell_index_options jsonb not null,
  constraint devils_plan_round_answer_templates_unique
    unique (quiz_id, round_index, display_expression)
);

create index idx_devils_plan_round_answer_templates_quiz_round
  on devils_plan_round_answer_templates(quiz_id, round_index);

-- ---------------------------------------------------------------------------
-- 5. Math-tower (수식의탑) templates
-- ---------------------------------------------------------------------------

create table math_tower_settings_templates (
  quiz_id uuid primary key references quizzes(id) on delete cascade,
  round_count int not null check (round_count between 1 and 10),
  time_limit_seconds int not null default 30 check (time_limit_seconds between 5 and 120),
  correct_points int not null check (correct_points > 0),
  wrong_points int not null check (wrong_points < 0),
  answer_visible_to_presenter boolean not null default true
);

-- Public content mirror of math_tower_rounds -- owner_select RLS.
create table math_tower_round_templates (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references quizzes(id) on delete cascade,
  round_index int not null,
  layer_count int not null check (layer_count between 2 and 7),
  blocks jsonb not null,
  target_number int not null,
  constraint math_tower_round_templates_quiz_round_unique unique (quiz_id, round_index),
  constraint math_tower_round_templates_blocks_min_count
    check (jsonb_array_length(blocks) >= 2 * layer_count)
);

create index idx_math_tower_round_templates_quiz_id on math_tower_round_templates(quiz_id);

-- Secret mirror of math_tower_round_answers -- zero RLS. Same
-- rationale as devils_plan_round_answer_templates above: math-tower's
-- own per-run progress table (math_tower_answer_progress) already
-- tracks participant/team solve state independently of this content
-- definition, so there's nothing progress-related to mirror here.
create table math_tower_round_answer_templates (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references quizzes(id) on delete cascade,
  round_index int not null,
  display_expression text not null,
  block_index_options jsonb not null,
  constraint math_tower_round_answer_templates_unique
    unique (quiz_id, round_index, display_expression)
);

create index idx_math_tower_round_answer_templates_quiz_round
  on math_tower_round_answer_templates(quiz_id, round_index);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table baseball_settings_templates enable row level security;
alter table baseball_round_templates enable row level security;
alter table cube_settings_templates enable row level security;
alter table cube_round_templates enable row level security;
alter table cube_round_secret_templates enable row level security;
alter table devils_plan_settings_templates enable row level security;
alter table devils_plan_round_templates enable row level security;
alter table devils_plan_round_answer_templates enable row level security;
alter table math_tower_settings_templates enable row level security;
alter table math_tower_round_templates enable row level security;
alter table math_tower_round_answer_templates enable row level security;

-- baseball_round_templates, cube_round_secret_templates,
-- devils_plan_round_answer_templates, math_tower_round_answer_templates:
-- RLS enabled above but ZERO policies for any role (see comments above
-- each table) -- deliberately no create policy statement for any of
-- them, same posture as their run_id-keyed siblings
-- (baseball_round_answers / cube_round_secrets /
-- devils_plan_round_answers / math_tower_round_answers).

-- Not secret -- owner_all so the presenter's own RLS-scoped client can
-- read/write these directly at room-creation time, same posture as
-- the run_id-keyed *_settings tables.
create policy "owner_all" on baseball_settings_templates for all
  using (exists (
    select 1 from quizzes q where q.id = baseball_settings_templates.quiz_id and q.owner_id = auth.uid()
  ))
  with check (exists (
    select 1 from quizzes q where q.id = baseball_settings_templates.quiz_id and q.owner_id = auth.uid()
  ));

create policy "owner_all" on cube_settings_templates for all
  using (exists (
    select 1 from quizzes q where q.id = cube_settings_templates.quiz_id and q.owner_id = auth.uid()
  ))
  with check (exists (
    select 1 from quizzes q where q.id = cube_settings_templates.quiz_id and q.owner_id = auth.uid()
  ));

create policy "owner_all" on devils_plan_settings_templates for all
  using (exists (
    select 1 from quizzes q
    where q.id = devils_plan_settings_templates.quiz_id and q.owner_id = auth.uid()
  ))
  with check (exists (
    select 1 from quizzes q
    where q.id = devils_plan_settings_templates.quiz_id and q.owner_id = auth.uid()
  ));

create policy "owner_all" on math_tower_settings_templates for all
  using (exists (
    select 1 from quizzes q
    where q.id = math_tower_settings_templates.quiz_id and q.owner_id = auth.uid()
  ))
  with check (exists (
    select 1 from quizzes q
    where q.id = math_tower_settings_templates.quiz_id and q.owner_id = auth.uid()
  ));

create policy "owner_select" on cube_round_templates for select
  using (exists (
    select 1 from quizzes q where q.id = cube_round_templates.quiz_id and q.owner_id = auth.uid()
  ));

create policy "owner_select" on devils_plan_round_templates for select
  using (exists (
    select 1 from quizzes q
    where q.id = devils_plan_round_templates.quiz_id and q.owner_id = auth.uid()
  ));

create policy "owner_select" on math_tower_round_templates for select
  using (exists (
    select 1 from quizzes q
    where q.id = math_tower_round_templates.quiz_id and q.owner_id = auth.uid()
  ));

-- ---------------------------------------------------------------------------
-- Grants (table-level grant is a separate gate from RLS, same rationale
-- as 00000000000003_grants.sql)
-- ---------------------------------------------------------------------------

grant select, insert, update, delete on
  baseball_settings_templates, cube_settings_templates,
  devils_plan_settings_templates, math_tower_settings_templates
to authenticated;

grant select on cube_round_templates, devils_plan_round_templates, math_tower_round_templates
to authenticated;

grant select, insert, update, delete on
  baseball_settings_templates, baseball_round_templates,
  cube_settings_templates, cube_round_templates, cube_round_secret_templates,
  devils_plan_settings_templates, devils_plan_round_templates, devils_plan_round_answer_templates,
  math_tower_settings_templates, math_tower_round_templates, math_tower_round_answer_templates
to service_role;
