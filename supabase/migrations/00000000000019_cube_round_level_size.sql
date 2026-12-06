-- Cube's cube_size moves from a room-wide setting to a per-round choice
-- (R: 매 라운드 문제 만들 때마다 큐브 크기를 바꿀 수 있게, 기본값 3x3x3) --
-- the presenter now picks it in the ROUNDS step of the setup wizard
-- (same UX as math-tower's per-round layerCount), not once in SETTINGS.
-- cube_rounds.front_view/side_view/top_view already store each round's
-- actual n×n grids independently of this column, and ProjectionGrid
-- already derives its rendered size from grid.length rather than from
-- cube_size -- so the column was purely a display/validation value with
-- no other table or runtime logic depending on it. Dropped outright
-- (not left unused at a default) since there is no single "whole room"
-- size left to represent once rounds can differ.
alter table cube_settings drop column cube_size;
alter table cube_settings_templates drop column cube_size;
