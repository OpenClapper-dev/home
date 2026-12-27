-- Projects with episodes (#36, src/projects.ts): a series of the author's own films. A project has
-- a name, a thumbnail and a description; an episode the same and a film on YouTube. A draft, visible
-- to its author only, until published. Thumbnails are in R2 beside the lists' covers (covers/<id>).
CREATE TABLE projects (
  id TEXT PRIMARY KEY,                     -- short random id, the public URL: /project/<id>
  user_id TEXT NOT NULL REFERENCES users(id),
  name TEXT NOT NULL,
  description TEXT,
  thumb TEXT,                              -- the id of its thumbnail in R2 (covers/<id>), optional
  published_at TEXT,                       -- NULL: a draft, visible to its author only
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX projects_user ON projects(user_id, updated_at);
CREATE INDEX projects_thumb ON projects(thumb);

CREATE TABLE episodes (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  thumb TEXT,                              -- as the project's
  youtube TEXT,                            -- the video's id on YouTube (11 characters), not its address
  created_at TEXT NOT NULL
);
CREATE INDEX episodes_project ON episodes(project_id, position);
CREATE INDEX episodes_thumb ON episodes(thumb);
