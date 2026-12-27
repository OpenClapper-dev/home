-- Film lists, articles and stills (issues #16, #33). The site's own users: separate from the Studio's,
-- made by the owner in /admin, email and password as in core. This file is what migrations 0002 to
-- 0007 came to before any of them reached production (it held 0001 only), without what #33 removed.

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  name TEXT NOT NULL,                      -- shown as the author of lists and articles
  password_hash TEXT NOT NULL,             -- pbkdf2-sha256$<iterations>$<salt>$<hash> (src/password.ts); "!" until the user set one
  created_at TEXT NOT NULL
);
-- A name is one user's alone, whatever its case: it is who an author is on the site.
CREATE UNIQUE INDEX users_name ON users(lower(name));

-- The link in a mail through which a user sets a password (a new account, or a new password the owner sends the link for).
-- One per user at a time, used once, 7 days; only the SHA-256 of its token is stored.
CREATE TABLE password_links (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX password_links_user ON password_links(user_id);

-- A session is an opaque random token in a cookie; only its SHA-256 is stored. Sliding 30 days.
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  last_used_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);

-- A film as TMDB described it when it was last fetched: one row per film, shared by every user.
-- TMDB's terms allow keeping it for at most 6 months, so the cron refreshes rows by fetched_at.
CREATE TABLE films (
  id INTEGER PRIMARY KEY,                  -- the TMDB id
  title TEXT NOT NULL,
  original_title TEXT,
  year INTEGER,
  directors TEXT NOT NULL DEFAULT '[]',    -- JSON list of names
  runtime INTEGER,                         -- minutes
  poster_path TEXT,                        -- TMDB's path; the page loads it from image.tmdb.org
  imdb_id TEXT,
  crew TEXT NOT NULL DEFAULT '{}',         -- JSON: role -> list of names; a role nobody is named for is absent
  cast TEXT NOT NULL DEFAULT '[]',         -- JSON list of { name, character }, in billing order
  fetched_at TEXT NOT NULL
);

CREATE TABLE lists (
  id TEXT PRIMARY KEY,                     -- short random id, the public URL: /list/<id>
  user_id TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  intro TEXT,
  cover TEXT,                              -- the id of its cover picture in R2 (covers/<id>), optional
  published_at TEXT,                       -- NULL: a draft, visible to its author only
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX lists_user ON lists(user_id, updated_at);

CREATE TABLE list_items (
  list_id TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
  film_id INTEGER NOT NULL REFERENCES films(id),
  position INTEGER NOT NULL,
  note TEXT,
  rating INTEGER,                          -- the author's own, 1 to 10
  tags TEXT NOT NULL DEFAULT '[]',         -- JSON list of free tags
  -- The author's alone, never public:
  active INTEGER NOT NULL DEFAULT 1,       -- 0: kept on the list, left out of everything public
  watched INTEGER NOT NULL DEFAULT 0,      -- the author's own tracking
  private_note TEXT,                       -- beside `note`, which readers see
  PRIMARY KEY (list_id, film_id)
);
CREATE INDEX list_items_film ON list_items(film_id);

-- An article is a document of blocks (packages/vocab/src/lists.ts, Doc), stored as JSON. It is
-- related to any number of films and lists through the two tables below, or to none.
-- A draft, visible to its author only, until published; saved whole, like a list (src/articles.ts).
CREATE TABLE articles (
  id TEXT PRIMARY KEY,                     -- short random id, the public URL: /article/<id>
  user_id TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '{"blocks":[]}',
  published_at TEXT,                       -- NULL: a draft, visible to its author only
  spoilers INTEGER NOT NULL DEFAULT 0,     -- the reader confirms before the article shows
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX articles_user ON articles(user_id, updated_at);

CREATE TABLE article_films (
  article_id TEXT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  film_id INTEGER NOT NULL REFERENCES films(id),
  PRIMARY KEY (article_id, film_id)
);
CREATE INDEX article_films_film ON article_films(film_id);

CREATE TABLE article_lists (
  article_id TEXT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  list_id TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
  PRIMARY KEY (article_id, list_id)
);
CREATE INDEX article_lists_list ON article_lists(list_id);

-- The stills library. Every still belongs to one film; the images are in R2 (MEDIA) under
-- stills/<id>/full and stills/<id>/thumb, a type column is NULL until that image arrived.
CREATE TABLE stills (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  film_id INTEGER NOT NULL REFERENCES films(id),
  type TEXT,
  thumb_type TEXT,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  bytes INTEGER NOT NULL DEFAULT 0,
  caption TEXT,
  timecode INTEGER,                        -- where in the film, in seconds
  created_at TEXT NOT NULL
);
CREATE INDEX stills_user ON stills(user_id, film_id);

-- Which stills an article embeds, in order: written on save from the body, so "in use" is one lookup.
CREATE TABLE article_stills (
  article_id TEXT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  still_id TEXT NOT NULL REFERENCES stills(id),
  position INTEGER NOT NULL,
  PRIMARY KEY (article_id, still_id)
);
CREATE INDEX article_stills_still ON article_stills(still_id);

-- Failed sign-ins (src/auth.ts), to slow down guessing a password: one row per failure and per key,
-- counted over 15 minutes and deleted after that. No address is stored as it is.
CREATE TABLE login_failures (
  key TEXT NOT NULL,   -- "e:" + SHA-256 of the email that was tried, or "i:" + SHA-256 of the address the try came from
  at TEXT NOT NULL
);
CREATE INDEX login_failures_key ON login_failures(key, at);

-- The link in a mail through which a person confirms that their address goes from the notification
-- list (src/deletion.ts). Used once, 24 hours; only the SHA-256 of its token is stored.
CREATE TABLE deletion_links (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL COLLATE NOCASE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX deletion_links_email ON deletion_links(email);
