-- Removes the separate "정답시도?" claim step from the baseball
-- sub-game: every turn now starts directly in TURN_ACTIVE (with
-- turn_expires_at already set) the moment it's assigned, instead of
-- parking in WAITING_TURN until the participant clicks a button that
-- used to call the now-deleted claim-turn route. WAITING_TURN is no
-- longer written anywhere in the app, so it's dropped from the CHECK
-- constraint here. Any leftover WAITING_TURN rows from rooms created
-- before this change are backfilled to ROUND_FINISHED (treated as "no
-- active turn" -- those test rooms are stale, not in-progress games
-- worth preserving turn state for).

update baseball_game_state set round_status = 'ROUND_FINISHED' where round_status = 'WAITING_TURN';

alter table baseball_game_state drop constraint baseball_game_state_round_status_allowed;
alter table baseball_game_state add constraint baseball_game_state_round_status_allowed
  check (round_status in ('TURN_ACTIVE', 'ROUND_FINISHED', 'GAME_FINISHED'));

alter table baseball_game_state alter column round_status set default 'ROUND_FINISHED';
