-- The cast of a film beside its crew: the first actors TMDB bills, each with the character played.
-- The public list shows them and can be narrowed by an actor.
ALTER TABLE films ADD COLUMN cast TEXT NOT NULL DEFAULT '[]';   -- JSON list of { name, character }, in billing order

-- As with the crew (0005): the snapshots taken before this are fetched again by the cron.
UPDATE films SET fetched_at = '1970-01-01T00:00:00.000Z';
