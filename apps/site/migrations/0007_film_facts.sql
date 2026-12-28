-- What a user knows about a film whatever list it is on (#50): how often they watched it (0: not yet)
-- and their rating. Until now both were kept per list entry, so the same film could be watched on one
-- list and not on another.
CREATE TABLE user_films (
  user_id TEXT NOT NULL REFERENCES users(id),
  film_id INTEGER NOT NULL REFERENCES films(id),
  seen INTEGER NOT NULL DEFAULT 0,         -- how often watched; 0: to watch
  rating INTEGER,                          -- half stars, 1 to 10
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, film_id)
);
CREATE INDEX user_films_film ON user_films(film_id);

-- From the entries there are: watched on any list counts once, the highest rating stands.
INSERT INTO user_films (user_id, film_id, seen, rating, updated_at)
SELECT l.user_id, i.film_id, max(i.watched), max(i.rating), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM list_items i JOIN lists l ON l.id = i.list_id
GROUP BY l.user_id, i.film_id;
-- list_items.watched and list_items.rating are not read any more; dropping them is a later step.

-- The one list every user has from the start: 'watched', every film they have watched. Its name is
-- fixed and it cannot be deleted. The Worker makes it when it is first asked for (src/lists.ts).
ALTER TABLE lists ADD COLUMN kind TEXT;
CREATE UNIQUE INDEX lists_kind ON lists(user_id, kind) WHERE kind IS NOT NULL;
