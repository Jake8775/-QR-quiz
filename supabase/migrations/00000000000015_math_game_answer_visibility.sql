-- Presenter-chosen toggle for cube/devils-plan: whether the round's
-- answer is shown on the presenter's own screen while the round is
-- still live (OPEN/CLAIMED), not just once it's ROUND_FINISHED. Default
-- true -- the presenter knows the answer by default (same baseline
-- expectation as baseball's "manual" mode, where the presenter typed
-- the answer in themselves), and can opt into hiding it per room if
-- they want participants to struggle without being tempted to peek.
--
-- This does NOT touch round generation (generateValidRound() in either
-- game stays untouched) -- it only gates when the already-generated
-- secret is exposed to the presenter-facing status routes. Devils-plan's
-- answer-candidate COUNT (totalAnswerCount/remainingAnswerCount) stays
-- unconditionally visible regardless of this flag (R: 후보정답이 몇개인지는
-- 알려줘야한다) -- only the unsolved combos' actual expressions are
-- gated by it.

alter table cube_settings
  add column answer_visible_to_presenter boolean not null default true;

alter table devils_plan_settings
  add column answer_visible_to_presenter boolean not null default true;
