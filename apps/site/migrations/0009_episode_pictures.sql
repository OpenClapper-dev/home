-- The two galleries of an episode (#52): stills from the film, and photos from behind the scenes.
-- A picture is uploaded for its episode (not from the stills library, which belongs to TMDB films);
-- its image is in R2 under covers/<id>, like a thumbnail, and public while the project is.
CREATE TABLE episode_pictures (
  id TEXT PRIMARY KEY,                     -- also its image in R2: covers/<id>
  episode_id TEXT NOT NULL REFERENCES episodes(id) ON DELETE CASCADE,
  gallery TEXT NOT NULL,                   -- 'stills' or 'bts'
  position INTEGER NOT NULL,
  caption TEXT,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX episode_pictures_episode ON episode_pictures(episode_id, gallery, position);
