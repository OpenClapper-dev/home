-- The crew of a film beside its directors: who TMDB names for each role the site keeps (the roles
-- and their order are CREW_ROLES in packages/vocab; which of TMDB's jobs make a role is in
-- src/films.ts). The public list shows it and can be narrowed by any of it.
ALTER TABLE films ADD COLUMN crew TEXT NOT NULL DEFAULT '{}';   -- JSON: role -> list of names; a role nobody is named for is absent

-- The snapshots taken before this have no crew. Marking them as never fetched makes the cron fetch
-- them again, a few per run (refreshFilms): nothing is removed, the rows are overwritten with what
-- TMDB says now.
UPDATE films SET fetched_at = '1970-01-01T00:00:00.000Z';
