-- The link in a mail through which a person confirms a deletion (src/deletion.ts): of their account
-- (user_id), or of an address on the notification list or in a request for an account (email). Used
-- once, 24 hours; only the SHA-256 of its token is stored.
CREATE TABLE deletion_links (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  email TEXT COLLATE NOCASE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX deletion_links_user ON deletion_links(user_id);
CREATE INDEX deletion_links_email ON deletion_links(email);
