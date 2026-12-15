-- The directors of photography of a film, beside its directors: the public list shows both and can
-- be narrowed to either.
ALTER TABLE films ADD COLUMN cinematographers TEXT NOT NULL DEFAULT '[]';   -- JSON list of names

-- The snapshots taken before this have no cinematographers. Marking them as never fetched makes the
-- cron fetch them again, a few per run (refreshFilms): nothing is removed, the rows are overwritten
-- with what TMDB says now.
UPDATE films SET fetched_at = '1970-01-01T00:00:00.000Z';
