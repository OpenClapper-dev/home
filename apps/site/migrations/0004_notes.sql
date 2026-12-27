-- Notes on a film while it runs (#35, src/notes.ts): one set of notes per user and film, holding
-- markers. A marker is stored the moment it is set, with the clock's time and nothing else; title,
-- description and the still are filled in later. Private: nothing here is ever public.
CREATE TABLE film_notes (
  id TEXT PRIMARY KEY,                     -- short random id: /me/notes/<id>
  user_id TEXT NOT NULL REFERENCES users(id),
  film_id INTEGER NOT NULL REFERENCES films(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX film_notes_user ON film_notes(user_id, film_id);

CREATE TABLE markers (
  id TEXT PRIMARY KEY,
  notes_id TEXT NOT NULL REFERENCES film_notes(id) ON DELETE CASCADE,
  at INTEGER NOT NULL,                     -- where in the film, in seconds
  title TEXT,
  text TEXT,
  want_still INTEGER NOT NULL DEFAULT 0,   -- a still is to be taken here
  still_id TEXT REFERENCES stills(id),     -- the still that was uploaded for it, in the library
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX markers_notes ON markers(notes_id, at);
CREATE INDEX markers_still ON markers(still_id);
