-- Failed sign-ins (src/auth.ts), to slow down guessing a password: one row per failure and per key,
-- counted over 15 minutes and deleted after that. No address is stored as it is.
CREATE TABLE login_failures (
  key TEXT NOT NULL,   -- "e:" + SHA-256 of the email that was tried, or "i:" + SHA-256 of the address the try came from
  at TEXT NOT NULL
);
CREATE INDEX login_failures_key ON login_failures(key, at);
