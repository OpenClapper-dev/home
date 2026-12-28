-- The commentary on a list entry becomes a document (#51, packages/vocab commentary.ts): a title, an
-- abstract, and markers (time, title, description, a still) with text between. JSON, in a column of
-- its own. `commentary`, the plain text of #34, is read as a commentary of one text section while an
-- entry has no document, and is no longer written: a save of the list moves it over.
ALTER TABLE list_items ADD COLUMN commentary_doc TEXT;

-- Which stills a commentary shows, written on every save of its list: "is this still in use" and "is
-- it public" are one lookup, as article_stills is for articles.
CREATE TABLE commentary_stills (
  list_id TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
  film_id INTEGER NOT NULL,
  still_id TEXT NOT NULL REFERENCES stills(id),
  PRIMARY KEY (list_id, film_id, still_id)
);
CREATE INDEX commentary_stills_still ON commentary_stills(still_id);
