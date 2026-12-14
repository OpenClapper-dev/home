-- Film lists, articles and stills (issue #16). The site's own users: separate from the Studio's,
-- created by the owner in /admin, email and password as in core.

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  name TEXT NOT NULL,                      -- shown as the author of lists and articles
  password_hash TEXT NOT NULL,             -- pbkdf2-sha256$<iterations>$<salt>$<hash> (src/password.ts); "!" until the user set one
  status TEXT NOT NULL DEFAULT 'active',   -- active | blocked
  trusted INTEGER NOT NULL DEFAULT 0,      -- set by the owner: this author's articles are public without a review
  created_at TEXT NOT NULL
);
-- A name is one user's alone, whatever its case: it is who an author is on the site.
CREATE UNIQUE INDEX users_name ON users(lower(name));

-- A request for an account (src/signup.ts): the email is confirmed through a link (as on the waiting
-- list), then the owner decides. Apart from the waiting list. The username stays taken while the
-- request is not rejected; approving makes the user with the username as its name.
CREATE TABLE signups (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  username TEXT NOT NULL COLLATE NOCASE,
  motivation TEXT NOT NULL,                -- in the person's words, at most 1000 characters
  background TEXT NOT NULL,                -- industry | fan
  status TEXT NOT NULL DEFAULT 'pending',  -- pending | approved | rejected
  created_at TEXT NOT NULL,
  confirmed_at TEXT,
  token TEXT UNIQUE,                       -- confirmation token; kept after confirming (a used link says so)
  token_sent_at TEXT,
  decided_at TEXT
);
CREATE INDEX signups_username ON signups(username);

-- The link in a mail through which a user sets a password (a new account, or a forgotten password).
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
  PRIMARY KEY (list_id, film_id)
);
CREATE INDEX list_items_film ON list_items(film_id);

-- An article is a document of blocks (packages/vocab/src/lists.ts, Doc), stored as JSON. It is
-- related to any number of films and lists through the two tables below, or to none.
-- Nothing is public before the owner has read it (src/articles.ts): title, body and spoilers are the
-- author's working copy; the live_* columns are the approved copy, which is what everyone else reads.
CREATE TABLE articles (
  id TEXT PRIMARY KEY,                     -- short random id, the public URL: /article/<id>
  user_id TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '{"blocks":[]}',
  published_at TEXT,                       -- public since; NULL: not public (never approved, or taken offline)
  spoilers INTEGER NOT NULL DEFAULT 0,     -- the reader confirms before the article shows
  live_title TEXT,                         -- the approved copy; live_body is NULL until the first approval
  live_body TEXT,
  live_spoilers INTEGER NOT NULL DEFAULT 0,
  submitted_at TEXT,                       -- the working copy waits for the owner since
  returned_at TEXT,                        -- sent back since: with its author, until it is submitted again
  reviewed_at TEXT,
  author_seen_at TEXT,                     -- when each side last read the conversation (review_messages)
  owner_seen_at TEXT,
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

-- The conversation about an article in review, between its author and the owner (src/thread.ts). The
-- steps of the review (submitted, sent back, approved) are lines in it, written by "system".
CREATE TABLE review_messages (
  id TEXT PRIMARY KEY,
  article_id TEXT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  author TEXT NOT NULL,                    -- owner | author | system
  text TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX review_messages_article ON review_messages(article_id, created_at);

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
